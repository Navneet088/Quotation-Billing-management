import { Prisma } from '@prisma/client';
import { prisma, runTransaction } from '../config/prisma';
import { HttpError, notFound } from '../utils/http';
import { ListQuery, skipTake, paginated } from '../utils/pagination';
import { calculateGst } from './gst.service';
import { partyTaxType, resolveParties, withDocumentNumber } from './document.service';
import { recomputeInvoicePayment } from './invoice.service';

export interface NoteItemInput {
  name: string;
  hsnSac?: string | null;
  unit?: string;
  quantity: number;
  rate: number;
  gstRate: number;
}

export interface CreditNoteInput {
  customerId: string;
  invoiceId?: string | null;
  date?: string | Date;
  reason?: string | null;
  items: NoteItemInput[];
  roundOff?: boolean;
}

export async function list(q: ListQuery & { customerId?: string; invoiceId?: string }) {
  const where: Prisma.CreditNoteWhereInput = { deletedAt: null };
  if (q.q) {
    where.OR = [
      { number: { contains: q.q } },
      { customer: { name: { contains: q.q, mode: 'insensitive' } } },
    ];
  }
  if (q.customerId) where.customerId = q.customerId;
  if (q.invoiceId) where.invoiceId = q.invoiceId;

  const [items, total] = await prisma.$transaction([
    prisma.creditNote.findMany({ where, orderBy: { createdAt: q.order }, ...skipTake(q), include: { customer: { select: { name: true } }, invoice: { select: { number: true } } } }),
    prisma.creditNote.count({ where }),
  ]);
  return paginated(items, total, q);
}

export async function getById(id: string) {
  const cn = await prisma.creditNote.findFirst({
    where: { id, deletedAt: null },
    include: { items: { orderBy: { position: 'asc' } }, customer: true, invoice: { select: { id: true, number: true, grandTotal: true } } },
  });
  if (!cn) throw notFound('Credit note');
  return cn;
}

/** Validates the invoice link and returns the live balance due that the credit applies against. */
async function resolveInvoice(invoiceId: string | null | undefined, creditTotal: number) {
  if (!invoiceId) return null;
  const invoice = await prisma.invoice.findFirst({ where: { id: invoiceId, deletedAt: null } });
  if (!invoice) throw new HttpError(400, 'Linked invoice not found');
  if (invoice.status === 'CANCELLED') throw new HttpError(400, 'Credit notes cannot be issued against a cancelled invoice.');
  if (Number(invoice.grandTotal) <= 0) throw new HttpError(400, 'The linked invoice has no amount to credit.');
  if (creditTotal > Number(invoice.balanceDue) + 0.005) {
    throw new HttpError(400, `Credit of ${creditTotal.toFixed(2)} exceeds the invoice's current balance due of ${Number(invoice.balanceDue).toFixed(2)}.`);
  }
  return invoice;
}

async function compute(input: CreditNoteInput) {
  const { company, customer } = await resolveParties(input.customerId);
  const settings = await prisma.appSettings.findFirst();
  const gstEnabled = settings?.gstEnabled ?? true;
  const taxType = partyTaxType(company.stateCode, customer?.stateCode, gstEnabled);
  const gst = calculateGst({
    items: input.items.map((it) => ({ quantity: it.quantity, rate: it.rate, gstRate: it.gstRate })),
    taxType,
    pricesIncludeTax: false,
    roundOff: input.roundOff !== false,
  });
  return { company, customer, taxType, gst };
}

function noteRows(input: CreditNoteInput, gst: ReturnType<typeof calculateGst>) {
  return input.items.map((it, i) => {
    const g = gst.items[i];
    return {
      position: i,
      name: it.name,
      hsnSac: it.hsnSac ?? null,
      unit: it.unit ?? 'NOS',
      quantity: new Prisma.Decimal(it.quantity),
      rate: new Prisma.Decimal(it.rate),
      gstRate: new Prisma.Decimal(it.gstRate),
      taxable: new Prisma.Decimal(g.taxable),
      cgst: new Prisma.Decimal(g.cgst),
      sgst: new Prisma.Decimal(g.sgst),
      igst: new Prisma.Decimal(g.igst),
      total: new Prisma.Decimal(g.total),
    };
  });
}

function snapshot(company: Record<string, unknown>, customer: Record<string, unknown | null>) {
  return {
    customerSnapshot: {
      name: customer.name ?? '', gstin: customer.gstin ?? null,
      address: customer.billingAddress ?? null, mobile: customer.mobile ?? null, email: customer.email ?? null,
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

export async function createCreditNote(input: CreditNoteInput) {
  if (!input.items.length) throw new HttpError(400, 'Add at least one item to the credit note.');
  if (input.items.some((it) => it.quantity <= 0 || it.rate < 0)) {
    throw new HttpError(400, 'Quantities must be positive and rates cannot be negative.');
  }
  const { company, customer, taxType, gst } = await compute(input);
  const creditTotal = Number(gst.grandTotal);
  if (creditTotal <= 0) throw new HttpError(400, 'Credit note total must be greater than zero.');
  await resolveInvoice(input.invoiceId, creditTotal);
  const date = input.date ? new Date(input.date) : new Date();

  return withDocumentNumber('CREDIT_NOTE', date, async (number) => {
    const cn = await prisma.creditNote.create({
      data: {
        number,
        customerId: input.customerId,
        invoiceId: input.invoiceId ?? null,
        date,
        reason: input.reason ?? null,
        taxType,
        taxableTotal: new Prisma.Decimal(gst.taxableTotal),
        cgstTotal: new Prisma.Decimal(gst.cgstTotal),
        sgstTotal: new Prisma.Decimal(gst.sgstTotal),
        igstTotal: new Prisma.Decimal(gst.igstTotal),
        roundOff: new Prisma.Decimal(gst.roundOff),
        grandTotal: new Prisma.Decimal(gst.grandTotal),
        ...snapshot(company as unknown as Record<string, unknown>, customer as unknown as Record<string, unknown>),
        items: { create: noteRows(input, gst) },
      },
      include: { items: { orderBy: { position: 'asc' } }, customer: true, invoice: { select: { id: true, number: true } } },
    });

    await prisma.paymentTransaction.create({
      data: {
        type: 'CREDIT_NOTE',
        customerId: input.customerId,
        refType: 'CREDIT_NOTE',
        refId: cn.id,
        refNumber: cn.number,
        credit: new Prisma.Decimal(gst.grandTotal),
        narration: `Credit note ${cn.number}${input.invoiceId ? ` against invoice` : ''}`,
      },
    });
    if (input.invoiceId) await recomputeInvoicePayment(input.invoiceId);
    return cn;
  });
}

export async function updateCreditNote(id: string, input: CreditNoteInput) {
  const existing = await prisma.creditNote.findFirst({ where: { id, deletedAt: null } });
  if (!existing) throw notFound('Credit note');
  if (!input.items.length) throw new HttpError(400, 'Add at least one item to the credit note.');
  const { taxType, gst } = await compute(input);
  const creditTotal = Number(gst.grandTotal);
  if (creditTotal <= 0) throw new HttpError(400, 'Credit note total must be greater than zero.');
  await resolveInvoice(input.invoiceId, creditTotal);

  const updated = await prisma.creditNote.update({
    where: { id },
    data: {
      customerId: input.customerId,
      invoiceId: input.invoiceId ?? null,
      date: input.date ? new Date(input.date) : existing.date,
      reason: input.reason ?? null,
      taxType,
      taxableTotal: new Prisma.Decimal(gst.taxableTotal),
      cgstTotal: new Prisma.Decimal(gst.cgstTotal),
      sgstTotal: new Prisma.Decimal(gst.sgstTotal),
      igstTotal: new Prisma.Decimal(gst.igstTotal),
      roundOff: new Prisma.Decimal(gst.roundOff),
      grandTotal: new Prisma.Decimal(gst.grandTotal),
      items: { deleteMany: {}, create: noteRows(input, gst) },
    },
    include: { items: { orderBy: { position: 'asc' } }, customer: true, invoice: { select: { id: true, number: true } } },
  });

  // Recompute both the old and the new linked invoice (the link may have changed).
  const affectedInvoices = new Set<string>();
  if (existing.invoiceId) affectedInvoices.add(existing.invoiceId);
  if (updated.invoiceId) affectedInvoices.add(updated.invoiceId);
  for (const invoiceId of affectedInvoices) await recomputeInvoicePayment(invoiceId);
  return updated;
}

export async function remove(id: string) {
  const existing = await prisma.creditNote.findFirst({ where: { id, deletedAt: null } });
  if (!existing) throw notFound('Credit note');

  if (!existing.invoiceId) {
    // Standalone credit note: no balances depend on it, so it can go permanently.
    await prisma.creditNote.delete({ where: { id } });
    return { deleted: true };
  }

  // Archived credit notes keep their ledger line; a compensating entry documents the reversal.
  await runTransaction(async (tx) => {
    await tx.creditNote.update({ where: { id }, data: { deletedAt: new Date() } });
    await tx.paymentTransaction.create({
      data: {
        type: 'CREDIT_NOTE',
        customerId: existing.customerId,
        refType: 'CREDIT_NOTE',
        refId: existing.id,
        refNumber: existing.number,
        debit: existing.grandTotal,
        narration: `Credit note ${existing.number} reversed`,
      },
    });
  });
  await recomputeInvoicePayment(existing.invoiceId);
  return { archived: true };
}
