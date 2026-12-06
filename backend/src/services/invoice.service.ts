import { Prisma, InvoiceStatus } from '@prisma/client';
import { prisma } from '../config/prisma';
import { HttpError, notFound } from '../utils/http';
import { ListQuery, skipTake, paginated } from '../utils/pagination';
import {
  buildItemRows, computeTotals, partyTaxType, resolveParties, withDocumentNumber,
  type DocumentItemInput,
} from './document.service';

/** Statuses an invoice can be edited in; anything with money on it is locked. */
export const EDITABLE_INVOICE_STATUSES: InvoiceStatus[] = ['DRAFT', 'UNPAID', 'OVERDUE'];

export interface InvoiceInput {
  customerId: string;
  date?: string | Date;
  dueDate?: string | Date | null;
  status?: InvoiceStatus;
  pricesIncludeTax?: boolean;
  paymentTerms?: string | null;
  transportDetails?: string | null;
  vehicleNumber?: string | null;
  items: DocumentItemInput[];
  freight?: number;
  freightGstRate?: number;
  roundOff?: boolean;
  notes?: string | null;
  terms?: string | null;
}

/**
 * Keeps invoice status in sync with due dates: unpaid invoices past their due
 * date become OVERDUE, and an OVERDUE invoice whose due date moved back into
 * the future returns to UNPAID. Cheap (two bulk updates), so it can run on
 * every list/dashboard read instead of needing a scheduler.
 */
export async function refreshOverdueInvoices() {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  await prisma.$transaction([
    prisma.invoice.updateMany({
      where: { deletedAt: null, status: 'UNPAID', balanceDue: { gt: 0 }, dueDate: { lt: today } },
      data: { status: 'OVERDUE' },
    }),
    prisma.invoice.updateMany({
      where: {
        deletedAt: null, status: 'OVERDUE',
        OR: [{ dueDate: null }, { dueDate: { gte: today } }],
      },
      data: { status: 'UNPAID' },
    }),
  ]);
}

export async function list(q: ListQuery & { status?: string; customerId?: string }) {
  await refreshOverdueInvoices();
  const where: Prisma.InvoiceWhereInput = { deletedAt: null };
  if (q.q) {
    where.OR = [
      { number: { contains: q.q } },
      { customer: { name: { contains: q.q, mode: 'insensitive' } } },
    ];
  }
  if (q.status) where.status = q.status as InvoiceStatus;
  if (q.customerId) where.customerId = q.customerId;

  const orderBy: Prisma.InvoiceOrderByWithRelationInput =
    q.sort === 'date' ? { date: q.order } : q.sort === 'dueDate' ? { dueDate: q.order } : { createdAt: q.order };

  const [items, total] = await prisma.$transaction([
    prisma.invoice.findMany({ where, orderBy, ...skipTake(q), include: { customer: { select: { name: true } } } }),
    prisma.invoice.count({ where }),
  ]);
  return paginated(items, total, q);
}

export async function getById(id: string) {
  const invoice = await prisma.invoice.findFirst({
    where: { id, deletedAt: null },
    include: {
      items: { orderBy: { position: 'asc' } },
      customer: true,
      allocations: { include: { receipt: { select: { number: true, date: true, mode: true, cancelledAt: true } } } },
      creditNotes: { where: { deletedAt: null }, select: { id: true, number: true, grandTotal: true, date: true } },
    },
  });
  if (!invoice) throw notFound('Invoice');
  return invoice;
}

async function computeGst(input: InvoiceInput, customerId: string) {
  const { company, customer } = await resolveParties(customerId);
  const settings = await prisma.appSettings.findFirst();
  const gstEnabled = settings?.gstEnabled ?? true;
  const taxType = partyTaxType(company.stateCode, customer?.stateCode, gstEnabled);
  const gst = computeTotals({
    items: input.items,
    freight: input.freight,
    freightGstRate: input.freightGstRate,
    roundOff: input.roundOff,
    pricesIncludeTax: input.pricesIncludeTax ?? false,
    taxType,
  });
  return { company, customer, taxType, gst };
}

function snapshot(company: { [k: string]: unknown }, customer: { [k: string]: unknown | null }) {
  return {
    customerSnapshot: {
      name: customer.name ?? '', gstin: customer.gstin ?? null,
      address: customer.billingAddress ?? null, shippingAddress: customer.shippingAddress ?? null,
      mobile: customer.mobile ?? null, email: customer.email ?? null,
      state: customer.state ?? null, city: customer.city ?? null, pincode: customer.pincode ?? null,
    } as unknown as Prisma.InputJsonValue,
    companySnapshot: {
      name: company.name, gstin: company.gstin, pan: company.pan, address: company.address,
      city: company.city, state: company.state, stateCode: company.stateCode, pincode: company.pincode,
      mobile: company.mobile, email: company.email, website: company.website,
      bankName: company.bankName, accountNumber: company.accountNumber,
      ifsc: company.ifsc, upiId: company.upiId, logoPath: company.logoPath, signaturePath: company.signaturePath,
      termsConditions: company.termsConditions,
    } as unknown as Prisma.InputJsonValue,
  };
}

export async function createInvoice(input: InvoiceInput) {
  const { company, customer, taxType, gst } = await computeGst(input, input.customerId);
  const date = input.date ? new Date(input.date) : new Date();
  const isDraft = input.status === 'DRAFT';

  return withDocumentNumber('INVOICE', date, async (number, tx) => {
    const rows = buildItemRows(input.items, gst);
    return tx.invoice.create({
      data: {
        number,
        customerId: input.customerId,
        date,
        dueDate: input.dueDate ? new Date(input.dueDate) : null,
        status: isDraft ? 'DRAFT' : 'UNPAID',
        taxType,
        pricesIncludeTax: input.pricesIncludeTax ?? false,
        subtotal: new Prisma.Decimal(gst.subtotal),
        discountTotal: new Prisma.Decimal(gst.discountTotal),
        taxableTotal: new Prisma.Decimal(gst.taxableTotal),
        cgstTotal: new Prisma.Decimal(gst.cgstTotal),
        sgstTotal: new Prisma.Decimal(gst.sgstTotal),
        igstTotal: new Prisma.Decimal(gst.igstTotal),
        freight: new Prisma.Decimal(gst.freight),
        roundOff: new Prisma.Decimal(gst.roundOff),
        grandTotal: new Prisma.Decimal(gst.grandTotal),
        balanceDue: new Prisma.Decimal(isDraft ? 0 : gst.grandTotal),
        paymentTerms: input.paymentTerms ?? null,
        transportDetails: input.transportDetails ?? null,
        vehicleNumber: input.vehicleNumber ?? null,
        notes: input.notes ?? null,
        terms: input.terms ?? null,
        ...snapshot(company as unknown as Record<string, unknown>, customer as unknown as Record<string, unknown>),
        items: { create: rows },
      },
      include: { items: { orderBy: { position: 'asc' } }, customer: true },
    });
  });
}

export async function updateInvoice(id: string, input: InvoiceInput) {
  const existing = await prisma.invoice.findFirst({ where: { id, deletedAt: null } });
  if (!existing) throw notFound('Invoice');
  if (!EDITABLE_INVOICE_STATUSES.includes(existing.status)) {
    throw new HttpError(409, `Invoice ${existing.number} is ${existing.status.toLowerCase()} and can no longer be edited.`);
  }
  if (Number(existing.amountPaid) > 0) {
    throw new HttpError(409, 'Invoices with recorded payments cannot be edited. Issue a credit note instead.');
  }

  const { taxType, gst } = await computeGst(input, input.customerId);
  const rows = buildItemRows(input.items, gst);

  const [updated] = await prisma.$transaction([
    prisma.invoice.update({
      where: { id: existing.id },
      data: {
        customerId: input.customerId,
        date: input.date ? new Date(input.date) : existing.date,
        dueDate: input.dueDate ? new Date(input.dueDate) : null,
        taxType,
        pricesIncludeTax: input.pricesIncludeTax ?? false,
        subtotal: new Prisma.Decimal(gst.subtotal),
        discountTotal: new Prisma.Decimal(gst.discountTotal),
        taxableTotal: new Prisma.Decimal(gst.taxableTotal),
        cgstTotal: new Prisma.Decimal(gst.cgstTotal),
        sgstTotal: new Prisma.Decimal(gst.sgstTotal),
        igstTotal: new Prisma.Decimal(gst.igstTotal),
        freight: new Prisma.Decimal(gst.freight),
        roundOff: new Prisma.Decimal(gst.roundOff),
        grandTotal: new Prisma.Decimal(gst.grandTotal),
        balanceDue: new Prisma.Decimal(existing.status === 'DRAFT' ? 0 : gst.grandTotal),
        paymentTerms: input.paymentTerms ?? null,
        transportDetails: input.transportDetails ?? null,
        vehicleNumber: input.vehicleNumber ?? null,
        notes: input.notes ?? null,
        terms: input.terms ?? null,
        items: { deleteMany: {}, create: rows },
      },
      include: { items: { orderBy: { position: 'asc' } }, customer: true },
    }),
    prisma.auditLog.create({
      data: {
        action: 'UPDATE',
        entity: 'Invoice',
        entityId: existing.id,
        summary: `Version history snapshot for ${existing.number}`,
        before: existing as unknown as Prisma.InputJsonValue,
        after: { items: input.items } as unknown as Prisma.InputJsonValue,
      },
    }),
  ]);
  // Editing changes the grand total — recompute the balance from live credit
  // notes (recorded payments are blocked above) instead of assuming the full
  // amount is still due.
  await recomputeInvoicePayment(existing.id);
  return getById(existing.id);
}

/** Cancelling stops collections; paid amounts stay recorded and must be refunded offline or via credit note. */
export async function setInvoiceStatus(id: string, status: 'UNPAID' | 'CANCELLED') {
  const existing = await prisma.invoice.findFirst({ where: { id, deletedAt: null } });
  if (!existing) throw notFound('Invoice');
  if (existing.status === 'DRAFT' && status === 'CANCELLED') {
    throw new HttpError(409, 'Draft invoices should be deleted, not cancelled.');
  }
  if (status === 'UNPAID' && existing.status !== 'CANCELLED') {
    throw new HttpError(409, 'Only cancelled invoices can be reopened.');
  }
  return prisma.invoice.update({
    where: { id },
    data: { status, ...(status === 'CANCELLED' ? { cancelledAt: new Date() } : { cancelledAt: null }) },
  });
}

export async function duplicateInvoice(id: string) {
  const source = await prisma.invoice.findFirst({ where: { id, deletedAt: null }, include: { items: true } });
  if (!source) throw notFound('Invoice');
  const items: DocumentItemInput[] = source.items.map((i) => ({
    productId: i.productId, name: i.name, description: i.description, hsnSac: i.hsnSac, unit: i.unit,
    quantity: Number(i.quantity), rate: Number(i.rate), discountPct: Number(i.discountPct),
    discountAmt: Number(i.discountAmt), gstRate: Number(i.gstRate),
  }));
  return createInvoice({
    customerId: source.customerId,
    pricesIncludeTax: source.pricesIncludeTax,
    items,
    freight: Number(source.freight),
    roundOff: Number(source.roundOff) !== 0,
    paymentTerms: source.paymentTerms,
    transportDetails: source.transportDetails,
    vehicleNumber: source.vehicleNumber,
    notes: source.notes,
    terms: source.terms,
    status: 'UNPAID',
  });
}

export async function removeInvoice(id: string) {
  const existing = await prisma.invoice.findFirst({ where: { id, deletedAt: null } });
  if (!existing) throw notFound('Invoice');
  if (Number(existing.amountPaid) > 0) {
    throw new HttpError(409, 'Invoices with payments recorded against them cannot be deleted. Cancel it instead.');
  }
  if (existing.status === 'DRAFT') {
    await prisma.invoice.delete({ where: { id } });
    return { deleted: true };
  }
  await prisma.invoice.update({ where: { id }, data: { deletedAt: new Date() } });
  return { archived: true };
}

/** Recomputes amountPaid / balanceDue / status from live (non-cancelled) allocations and live credit notes. */
export async function recomputeInvoicePayment(invoiceId: string, tx: Prisma.TransactionClient = prisma) {
  const invoice = await tx.invoice.findUnique({
    where: { id: invoiceId },
    include: {
      allocations: { include: { receipt: { select: { cancelledAt: true } } } },
    },
  });
  if (!invoice) return null;
  const paid = invoice.allocations
    .filter((a) => !a.receipt.cancelledAt)
    .reduce((sum, a) => sum + Number(a.amount), 0);
  // Live (non-archived) credit notes linked to this invoice reduce the balance too.
  const credited = await tx.creditNote.aggregate({
    _sum: { grandTotal: true },
    where: { invoiceId, deletedAt: null },
  });
  const credit = Number(credited._sum.grandTotal ?? 0);
  const balance = Number(invoice.grandTotal) - paid - credit;
  let status = invoice.status;
  if (invoice.status !== 'DRAFT' && invoice.status !== 'CANCELLED') {
    status = balance <= 0 ? 'PAID' : paid > 0 ? 'PARTIALLY_PAID' : 'UNPAID';
  }
  return tx.invoice.update({
    where: { id: invoiceId },
    data: {
      amountPaid: new Prisma.Decimal(paid.toFixed(2)),
      balanceDue: new Prisma.Decimal(Math.max(0, balance).toFixed(2)),
      status,
    },
  });
}

/** Public (token-gated) read-only view used by the shareable customer page. */
export async function getPublicByToken(token: string) {
  const invoice = await prisma.invoice.findFirst({
    where: { publicToken: token, deletedAt: null, status: { not: 'DRAFT' } },
    include: { items: { orderBy: { position: 'asc' as const } }, customer: { select: { name: true } } },
  });
  if (!invoice) throw notFound('Invoice');
  return invoice;
}
