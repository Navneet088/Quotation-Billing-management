import { Prisma, ProformaStatus } from '@prisma/client';
import { prisma } from '../config/prisma';
import { HttpError, notFound } from '../utils/http';
import { ListQuery, skipTake, paginated } from '../utils/pagination';
import {
  buildItemRows, computeTotals, partyTaxType, resolveParties, withDocumentNumber,
  type DocumentItemInput,
} from './document.service';
import { recomputeInvoicePayment } from './invoice.service';

const EDITABLE_STATUSES: ProformaStatus[] = ['DRAFT', 'SENT'];

export interface ProformaInput {
  customerId: string;
  date?: string | Date;
  validUntil?: string | Date | null;
  status?: ProformaStatus;
  pricesIncludeTax?: boolean;
  items: DocumentItemInput[];
  freight?: number;
  freightGstRate?: number;
  roundOff?: boolean;
  notes?: string | null;
  terms?: string | null;
}

export async function list(q: ListQuery & { status?: string; customerId?: string }) {
  const where: Prisma.ProformaInvoiceWhereInput = { deletedAt: null };
  if (q.q) {
    where.OR = [
      { number: { contains: q.q } },
      { customer: { name: { contains: q.q, mode: 'insensitive' } } },
    ];
  }
  if (q.status) where.status = q.status as ProformaStatus;
  if (q.customerId) where.customerId = q.customerId;

  const [items, total] = await prisma.$transaction([
    prisma.proformaInvoice.findMany({ where, orderBy: { createdAt: q.order }, ...skipTake(q), include: { customer: { select: { name: true } } } }),
    prisma.proformaInvoice.count({ where }),
  ]);
  return paginated(items, total, q);
}

export async function getById(id: string) {
  const proforma = await prisma.proformaInvoice.findFirst({
    where: { id, deletedAt: null },
    include: { items: { orderBy: { position: 'asc' } }, customer: true },
  });
  if (!proforma) throw notFound('Proforma invoice');
  return proforma;
}

async function compute(input: ProformaInput) {
  const { company, customer } = await resolveParties(input.customerId);
  const settings = await prisma.appSettings.findFirst();
  const gstEnabled = settings?.gstEnabled ?? true;
  const taxType = partyTaxType(company.stateCode, customer?.stateCode, gstEnabled);
  const gst = computeTotals({
    items: input.items, freight: input.freight, freightGstRate: input.freightGstRate,
    roundOff: input.roundOff, pricesIncludeTax: input.pricesIncludeTax ?? false, taxType,
  });
  return { company, customer, taxType, gst };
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

export async function createProforma(input: ProformaInput) {
  const { company, customer, taxType, gst } = await compute(input);
  const date = input.date ? new Date(input.date) : new Date();
  return withDocumentNumber('PROFORMA', date, async (number) => {
    return prisma.proformaInvoice.create({
      data: {
        number,
        customerId: input.customerId,
        date,
        validUntil: input.validUntil ? new Date(input.validUntil) : null,
        status: input.status === 'SENT' ? 'SENT' : 'DRAFT',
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
        notes: input.notes ?? null,
        terms: input.terms ?? null,
        ...snapshot(company as unknown as Record<string, unknown>, customer as unknown as Record<string, unknown>),
        items: { create: buildItemRows(input.items, gst) },
      },
      include: { items: { orderBy: { position: 'asc' } }, customer: true },
    });
  });
}

export async function updateProforma(id: string, input: ProformaInput) {
  const existing = await prisma.proformaInvoice.findFirst({ where: { id, deletedAt: null } });
  if (!existing) throw notFound('Proforma invoice');
  if (!EDITABLE_STATUSES.includes(existing.status)) {
    throw new HttpError(409, `Proforma ${existing.number} is ${existing.status.toLowerCase()} and can no longer be edited.`);
  }
  const { taxType, gst } = await compute(input);
  return prisma.proformaInvoice.update({
    where: { id },
    data: {
      customerId: input.customerId,
      date: input.date ? new Date(input.date) : existing.date,
      validUntil: input.validUntil ? new Date(input.validUntil) : null,
      status: input.status && EDITABLE_STATUSES.includes(input.status) ? input.status : existing.status,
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
      notes: input.notes ?? null,
      terms: input.terms ?? null,
      items: { deleteMany: {}, create: buildItemRows(input.items, gst) },
    },
    include: { items: { orderBy: { position: 'asc' } }, customer: true },
  });
}

export async function setStatus(id: string, status: ProformaStatus) {
  const existing = await prisma.proformaInvoice.findFirst({ where: { id, deletedAt: null } });
  if (!existing) throw notFound('Proforma invoice');
  if (existing.status === 'CONVERTED') throw new HttpError(409, 'Converted proformas cannot change status');
  return prisma.proformaInvoice.update({ where: { id }, data: { status } });
}

export async function duplicate(id: string) {
  const source = await prisma.proformaInvoice.findFirst({ where: { id, deletedAt: null }, include: { items: true } });
  if (!source) throw notFound('Proforma invoice');
  const items: DocumentItemInput[] = source.items.map((i) => ({
    productId: i.productId, name: i.name, description: i.description, hsnSac: i.hsnSac, unit: i.unit,
    quantity: Number(i.quantity), rate: Number(i.rate), discountPct: Number(i.discountPct),
    discountAmt: Number(i.discountAmt), gstRate: Number(i.gstRate),
  }));
  return createProforma({
    customerId: source.customerId, pricesIncludeTax: source.pricesIncludeTax, items,
    freight: Number(source.freight), roundOff: Number(source.roundOff) !== 0,
    notes: source.notes, terms: source.terms, status: 'DRAFT',
  });
}

export async function remove(id: string) {
  const existing = await prisma.proformaInvoice.findFirst({ where: { id, deletedAt: null } });
  if (!existing) throw notFound('Proforma invoice');
  if (existing.status === 'CONVERTED') throw new HttpError(409, 'Converted proformas cannot be deleted');
  if (existing.status === 'DRAFT') {
    await prisma.proformaInvoice.delete({ where: { id } });
    return { deleted: true };
  }
  await prisma.proformaInvoice.update({ where: { id }, data: { deletedAt: new Date() } });
  return { archived: true };
}

/** Converts a proforma into a tax invoice (same pipeline as quotation conversion). */
export async function convertProformaToInvoice(proformaId: string) {
  const source = await prisma.proformaInvoice.findFirst({
    where: { id: proformaId, deletedAt: null },
    include: { items: true, customer: true },
  });
  if (!source) throw new HttpError(404, 'Proforma invoice not found');
  if (source.status === 'CONVERTED') throw new HttpError(409, 'Proforma is already converted');

  const items: DocumentItemInput[] = source.items.map((i) => ({
    productId: i.productId, name: i.name, description: i.description, hsnSac: i.hsnSac, unit: i.unit,
    quantity: Number(i.quantity), rate: Number(i.rate), discountPct: Number(i.discountPct),
    discountAmt: Number(i.discountAmt), gstRate: Number(i.gstRate),
  }));

  const { company, taxType } = await compute({
    customerId: source.customerId, items,
    pricesIncludeTax: source.pricesIncludeTax,
  });
  const gst = computeTotals({
    items, freight: Number(source.freight), roundOff: Number(source.roundOff) !== 0,
    pricesIncludeTax: source.pricesIncludeTax, taxType,
  });

  return withDocumentNumber('INVOICE', new Date(), async (number) => {
    const invoice = await prisma.invoice.create({
      data: {
        number,
        customerId: source.customerId,
        proformaId: source.id,
        date: new Date(),
        status: 'UNPAID',
        taxType,
        pricesIncludeTax: source.pricesIncludeTax,
        subtotal: new Prisma.Decimal(gst.subtotal),
        discountTotal: new Prisma.Decimal(gst.discountTotal),
        taxableTotal: new Prisma.Decimal(gst.taxableTotal),
        cgstTotal: new Prisma.Decimal(gst.cgstTotal),
        sgstTotal: new Prisma.Decimal(gst.sgstTotal),
        igstTotal: new Prisma.Decimal(gst.igstTotal),
        freight: new Prisma.Decimal(gst.freight),
        roundOff: new Prisma.Decimal(gst.roundOff),
        grandTotal: new Prisma.Decimal(gst.grandTotal),
        balanceDue: new Prisma.Decimal(gst.grandTotal),
        terms: source.terms,
        notes: source.notes,
        customerSnapshot: source.customerSnapshot as Prisma.InputJsonValue,
        companySnapshot: source.companySnapshot as Prisma.InputJsonValue,
        items: { create: buildItemRows(items, gst) },
      },
      include: { items: { orderBy: { position: 'asc' } } },
    });

    await prisma.proformaInvoice.update({
      where: { id: source.id },
      data: { status: 'CONVERTED', convertedInvoiceId: invoice.id },
    });
    await prisma.paymentTransaction.create({
      data: {
        type: 'INVOICE_RAISED',
        customerId: source.customerId,
        refType: 'INVOICE',
        refId: invoice.id,
        refNumber: invoice.number,
        debit: new Prisma.Decimal(gst.grandTotal),
        narration: `Invoice ${invoice.number} (from proforma ${source.number})`,
      },
    });
    await recomputeInvoicePayment(invoice.id);
    return invoice;
  });
}
