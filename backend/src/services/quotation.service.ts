import { Prisma, QuotationStatus } from '@prisma/client';
import { prisma } from '../config/prisma';
import { HttpError, notFound } from '../utils/http';
import { ListQuery, skipTake, paginated } from '../utils/pagination';
import {
  buildItemRows, computeTotals, partyTaxType, resolveParties, withDocumentNumber,
  type DocumentItemInput,
} from './document.service';
import { randomUUID } from 'crypto';

const EDITABLE_STATUSES: QuotationStatus[] = ['DRAFT', 'SENT', 'REJECTED'];
const CONSUMED_STATUSES: QuotationStatus[] = ['ACCEPTED', 'EXPIRED', 'CONVERTED'];

export interface QuotationInput {
  customerId: string;
  date?: string | Date;
  validUntil?: string | Date | null;
  status?: QuotationStatus;
  pricesIncludeTax?: boolean;
  items: DocumentItemInput[];
  freight?: number;
  freightGstRate?: number;
  roundOff?: boolean;
  notes?: string | null;
  terms?: string | null;
}

export async function list(q: ListQuery & { status?: string; customerId?: string }) {
  const where: Prisma.QuotationWhereInput = { deletedAt: null };
  if (q.q) {
    where.OR = [
      { number: { contains: q.q } },
      { customer: { name: { contains: q.q, mode: 'insensitive' } } },
    ];
  }
  if (q.status) where.status = q.status as QuotationStatus;
  if (q.customerId) where.customerId = q.customerId;

  const orderBy: Prisma.QuotationOrderByWithRelationInput = q.sort === 'date' ? { date: q.order } : { createdAt: q.order };

  const [items, total] = await prisma.$transaction([
    prisma.quotation.findMany({ where, orderBy, ...skipTake(q), include: { customer: { select: { name: true } } } }),
    prisma.quotation.count({ where }),
  ]);
  return paginated(items, total, q);
}

export async function getById(id: string) {
  const quotation = await prisma.quotation.findFirst({
    where: { id, deletedAt: null },
    include: { items: { orderBy: { position: 'asc' } }, customer: true },
  });
  if (!quotation) throw notFound('Quotation');
  return quotation;
}

async function createQuotation(input: QuotationInput) {
  const { company, customer } = await resolveParties(input.customerId);
  const settings = await prisma.appSettings.findFirst();
  const gstEnabled = settings?.gstEnabled ?? true;
  const taxType = partyTaxType(company.stateCode, customer?.stateCode, gstEnabled);
  const date = input.date ? new Date(input.date) : new Date();

  const gst = computeTotals({
    items: input.items,
    freight: input.freight,
    freightGstRate: input.freightGstRate,
    roundOff: input.roundOff,
    pricesIncludeTax: input.pricesIncludeTax ?? false,
    taxType,
  });

  return withDocumentNumber('QUOTATION', date, async (number) => {
    const rows = buildItemRows(input.items, gst);
    return prisma.quotation.create({
      data: {
        number,
        customerId: input.customerId,
        date,
        validUntil: input.validUntil ? new Date(input.validUntil) : null,
        status: input.status && ['DRAFT', 'SENT'].includes(input.status) ? input.status : 'DRAFT',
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
        customerSnapshot: {
          name: customer?.name ?? '',
          gstin: customer?.gstin ?? null,
          address: customer?.billingAddress ?? null,
          shippingAddress: customer?.shippingAddress ?? null,
          mobile: customer?.mobile ?? null,
          email: customer?.email ?? null,
          state: customer?.state ?? null,
          city: customer?.city ?? null,
          pincode: customer?.pincode ?? null,
        },
        companySnapshot: {
          name: company.name, gstin: company.gstin, pan: company.pan, address: company.address,
          city: company.city, state: company.state, stateCode: company.stateCode, pincode: company.pincode,
          mobile: company.mobile, email: company.email, website: company.website,
          bankName: company.bankName, accountNumber: company.accountNumber,
          ifsc: company.ifsc, upiId: company.upiId, logoPath: company.logoPath, signaturePath: company.signaturePath,
          termsConditions: company.termsConditions,
        },
        publicToken: randomUUID(),
        items: { create: rows },
      },
      include: { items: { orderBy: { position: 'asc' } }, customer: true },
    });
  });
}

export { createQuotation };

export async function updateQuotation(id: string, input: QuotationInput) {
  const existing = await prisma.quotation.findFirst({ where: { id, deletedAt: null } });
  if (!existing) throw notFound('Quotation');
  if (CONSUMED_STATUSES.includes(existing.status)) {
    throw new HttpError(409, `Quotation ${existing.number} is ${existing.status.toLowerCase()} and can no longer be edited. Duplicate it instead.`);
  }

  const { company, customer } = await resolveParties(input.customerId);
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
  const rows = buildItemRows(input.items, gst);

  const [updated] = await prisma.$transaction([
    prisma.quotation.update({
      where: { id: existing.id },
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
        items: { deleteMany: {}, create: rows },
      },
      include: { items: { orderBy: { position: 'asc' } }, customer: true },
    }),
    // Version history: full prior snapshot kept in the audit trail.
    prisma.auditLog.create({
      data: {
        action: 'UPDATE',
        entity: 'Quotation',
        entityId: existing.id,
        summary: `Version history snapshot for ${existing.number} (v update)`,
        before: existing as unknown as Prisma.InputJsonValue,
        after: { items: input.items } as unknown as Prisma.InputJsonValue,
      },
    }),
  ]);
  return updated;
}

export async function setStatus(id: string, status: QuotationStatus) {
  const existing = await prisma.quotation.findFirst({ where: { id, deletedAt: null } });
  if (!existing) throw notFound('Quotation');
  if (existing.status === 'CONVERTED') throw new HttpError(409, 'Converted quotations cannot change status');

  const updated = await prisma.quotation.update({
    where: { id },
    data: {
      status,
      ...(status === 'ACCEPTED' || status === 'REJECTED' ? { respondedAt: new Date() } : {}),
    },
  });
  return updated;
}

export async function duplicate(id: string) {
  const source = await prisma.quotation.findFirst({ where: { id, deletedAt: null }, include: { items: true, customer: true } });
  if (!source) throw notFound('Quotation');
  const items: DocumentItemInput[] = source.items.map((i) => ({
    productId: i.productId,
    name: i.name,
    description: i.description,
    hsnSac: i.hsnSac,
    unit: i.unit,
    quantity: Number(i.quantity),
    rate: Number(i.rate),
    discountPct: Number(i.discountPct),
    discountAmt: Number(i.discountAmt),
    gstRate: Number(i.gstRate),
  }));
  return createQuotation({
    customerId: source.customerId,
    pricesIncludeTax: source.pricesIncludeTax,
    items,
    freight: Number(source.freight),
    roundOff: Number(source.roundOff) !== 0,
    notes: source.notes,
    terms: source.terms,
    status: 'DRAFT',
  });
}

export async function remove(id: string) {
  const existing = await prisma.quotation.findFirst({ where: { id, deletedAt: null } });
  if (!existing) throw notFound('Quotation');
  if (existing.status === 'CONVERTED') throw new HttpError(409, 'Converted quotations cannot be deleted');
  if (existing.status === 'DRAFT') {
    await prisma.quotation.delete({ where: { id } });
    return { deleted: true };
  }
  await prisma.quotation.update({ where: { id }, data: { deletedAt: new Date() } });
  return { archived: true };
}

/** Public (token-gated) view used by the shareable customer page. */
export async function getPublicByToken(token: string) {
  const quotation = await prisma.quotation.findFirst({
    where: { publicToken: token, deletedAt: null },
    include: { items: { orderBy: { position: 'asc' } }, customer: { select: { name: true } } },
  });
  if (!quotation) throw notFound('Quotation');
  return quotation;
}

/** Customer response from the public page. */
export async function respondByToken(token: string, action: 'ACCEPT' | 'REJECT') {
  const quotation = await prisma.quotation.findFirst({ where: { publicToken: token, deletedAt: null } });
  if (!quotation) throw notFound('Quotation');
  if (quotation.status === 'CONVERTED') throw new HttpError(409, 'This quotation has already been processed.');
  const updated = await prisma.quotation.update({
    where: { id: quotation.id },
    data: { status: action === 'ACCEPT' ? 'ACCEPTED' : 'REJECTED', respondedAt: new Date() },
  });
  return updated;
}

export { CONSUMED_STATUSES, EDITABLE_STATUSES };
