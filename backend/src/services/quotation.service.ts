import { Prisma, QuotationStatus } from '@prisma/client';
import { prisma } from '../config/prisma';
import { currentBusinessId } from '../config/tenant';
import { HttpError, notFound } from '../utils/http';
import { ListQuery, skipTake, paginated } from '../utils/pagination';
import {
  buildChargeRows, buildQuotationItemRows, computeTotals, partyTaxType, resolveParties, withDocumentNumber,
  type DocumentItemInput,
} from './document.service';
import { randomUUID } from 'crypto';
import { parseRangeDate } from './report.service';

const EDITABLE_STATUSES: QuotationStatus[] = ['DRAFT', 'SENT', 'REJECTED'];
const CONSUMED_STATUSES: QuotationStatus[] = ['ACCEPTED', 'EXPIRED', 'CONVERTED'];

/**
 * Marks issued quotations past their valid-until date as Expired.
 *
 * Runs on every list/detail/dashboard read, so the status is always correct
 * even when no scheduler is deployed. Drafts are intentionally left alone:
 * they were never sent to the customer.
 */
export async function expireQuotations(businessId = currentBusinessId()) {
  const result = await prisma.quotation.updateMany({
    where: {
      businessId,
      deletedAt: null,
      status: 'SENT',
      validUntil: { not: null, lt: new Date() },
    },
    data: { status: 'EXPIRED' },
  });
  return result.count;
}

export interface QuotationChargeInput {
  name: string;
  amount: number;
  isTaxable?: boolean;
  gstRate?: number;
}

export type OverallDiscountType = 'NONE' | 'PERCENT' | 'AMOUNT';

export interface QuotationInput {
  customerId: string;
  date?: string | Date;
  validUntil?: string | Date | null;
  status?: QuotationStatus;
  pricesIncludeTax?: boolean;
  subject?: string | null;
  projectName?: string | null;
  referenceNumber?: string | null;
  overallDiscountType?: OverallDiscountType;
  overallDiscountValue?: number;
  items: DocumentItemInput[];
  charges?: QuotationChargeInput[];
  freight?: number;
  freightGstRate?: number;
  roundOff?: boolean;
  notes?: string | null;
  terms?: string | null;
  paymentTerms?: string | null;
  deliveryTimeline?: string | null;
  warranty?: string | null;
  additionalInstructions?: string | null;
  pdfLanguage?: 'EN' | 'HI';
  template?: string;
}

/** Compact company snapshot used by PDFs and public pages. */
function companySnapshotOf(company: Awaited<ReturnType<typeof resolveParties>>['company']) {
  return {
    name: company.name,
    gstin: company.gstin,
    pan: company.pan,
    address: [company.addressLine1, company.addressLine2].filter(Boolean).join(', '),
    city: company.city,
    state: company.state,
    stateCode: company.stateCode,
    pincode: company.pincode,
    country: company.country,
    mobile: company.mobile,
    email: company.email,
    website: company.website,
    bankName: company.bankName,
    accountHolder: company.accountHolder,
    accountNumber: company.accountNumber,
    ifsc: company.ifsc,
    bankBranch: company.bankBranch,
    upiId: company.upiId,
    logoPath: company.logoPath,
    signaturePath: company.signaturePath,
    stampPath: company.stampPath,
    termsConditions: company.defaultTerms,
    brandColor: company.brandColor,
    logoPosition: company.logoPosition,
    showGst: company.showGst,
    showBank: company.showBank,
    showSignature: company.showSignature,
    showStamp: company.showStamp,
    showDescriptions: company.showDescriptions,
    pdfFooter: company.pdfFooter,
    signatoryName: company.signatoryName,
  };
}

/** Serializable form of the input, stored in revision history so it can be restored. */
function normalizeInput(input: QuotationInput) {
  return {
    customerId: input.customerId,
    date: input.date ? new Date(input.date).toISOString() : undefined,
    validUntil: input.validUntil ? new Date(input.validUntil).toISOString() : null,
    status: input.status,
    pricesIncludeTax: input.pricesIncludeTax ?? false,
    subject: input.subject ?? null,
    projectName: input.projectName ?? null,
    referenceNumber: input.referenceNumber ?? null,
    overallDiscountType: input.overallDiscountType ?? 'NONE',
    overallDiscountValue: input.overallDiscountValue ?? 0,
    items: input.items.map((i) => ({
      productId: i.productId ?? null,
      name: i.name,
      description: i.description ?? null,
      hsnSac: i.hsnSac ?? null,
      unit: i.unit ?? 'NOS',
      quantity: i.quantity,
      rate: i.rate,
      discountPct: i.discountPct ?? 0,
      discountAmt: i.discountAmt ?? 0,
      gstRate: i.gstRate,
      isOptional: Boolean(i.isOptional),
      includeInTotal: i.isOptional ? Boolean(i.includeInTotal) : true,
    })),
    charges: (input.charges ?? []).map((c) => ({
      name: c.name,
      amount: c.amount,
      isTaxable: Boolean(c.isTaxable),
      gstRate: c.gstRate ?? 0,
    })),
    freight: input.freight ?? 0,
    freightGstRate: input.freightGstRate ?? 0,
    roundOff: input.roundOff ?? true,
    notes: input.notes ?? null,
    terms: input.terms ?? null,
    paymentTerms: input.paymentTerms ?? null,
    deliveryTimeline: input.deliveryTimeline ?? null,
    warranty: input.warranty ?? null,
    additionalInstructions: input.additionalInstructions ?? null,
    pdfLanguage: input.pdfLanguage ?? 'EN',
    template: input.template ?? 'classic',
  } satisfies Record<string, unknown>;
}

function revisionSnapshot(q: {
  number: string;
  status: QuotationStatus;
  revisionNumber: number;
}, input: QuotationInput) {
  const normalized = normalizeInput(input);
  return {
    number: q.number,
    status: q.status,
    revisionNumber: q.revisionNumber,
    input: normalized,
  } as unknown as Prisma.InputJsonValue;
}

export async function list(
  q: ListQuery & { status?: string; customerId?: string; dateFrom?: string; dateTo?: string; minAmount?: string; maxAmount?: string },
  businessId = currentBusinessId(),
) {
  await expireQuotations(businessId);
  const where: Prisma.QuotationWhereInput = { businessId, deletedAt: null };
  if (q.q) {
    where.OR = [
      { number: { contains: q.q } },
      { subject: { contains: q.q, mode: 'insensitive' } },
      { projectName: { contains: q.q, mode: 'insensitive' } },
      { referenceNumber: { contains: q.q, mode: 'insensitive' } },
      { customer: { name: { contains: q.q, mode: 'insensitive' } } },
    ];
  }
  if (q.status) where.status = q.status as QuotationStatus;
  if (q.customerId) where.customerId = q.customerId;
  if (q.dateFrom || q.dateTo) {
    where.date = {
      ...(q.dateFrom ? { gte: parseRangeDate(q.dateFrom) } : {}),
      ...(q.dateTo ? { lte: parseRangeDate(q.dateTo, true) } : {}),
    };
  }
  if (q.minAmount || q.maxAmount) {
    where.grandTotal = {
      ...(q.minAmount ? { gte: new Prisma.Decimal(q.minAmount) } : {}),
      ...(q.maxAmount ? { lte: new Prisma.Decimal(q.maxAmount) } : {}),
    };
  }

  const orderBy: Prisma.QuotationOrderByWithRelationInput = q.sort === 'date' ? { date: q.order } : { createdAt: q.order };

  const [items, total] = await prisma.$transaction([
    prisma.quotation.findMany({
      where,
      orderBy,
      ...skipTake(q),
      include: { customer: { select: { name: true } }, _count: { select: { revisions: true } } },
    }),
    prisma.quotation.count({ where }),
  ]);
  return paginated(items, total, q);
}

export async function getById(id: string, businessId = currentBusinessId()) {
  await expireQuotations(businessId);
  const quotation = await prisma.quotation.findFirst({
    where: { id, businessId, deletedAt: null },
    include: {
      items: { orderBy: { position: 'asc' } },
      charges: { orderBy: { position: 'asc' } },
      customer: true,
      revisions: { orderBy: { revisionNumber: 'desc' }, select: { id: true, revisionNumber: true, summary: true, changedBy: true, changedAt: true } },
    },
  });
  if (!quotation) throw notFound('Quotation');
  return quotation;
}

async function createQuotation(input: QuotationInput, businessId = currentBusinessId()) {
  const { company, customer } = await resolveParties(input.customerId, null, businessId);
  const settings = await prisma.appSettings.findFirst();
  const gstEnabled = settings?.gstEnabled ?? true;
  const taxType = partyTaxType(company.stateCode, customer?.stateCode, gstEnabled);
  const date = input.date ? new Date(input.date) : new Date();
  const overallDiscount = {
    type: input.overallDiscountType ?? 'NONE',
    value: input.overallDiscountValue ?? 0,
  };

  const gst = computeTotals({
    items: input.items,
    freight: input.freight,
    freightGstRate: input.freightGstRate,
    charges: input.charges,
    overallDiscount,
    roundOff: input.roundOff,
    pricesIncludeTax: input.pricesIncludeTax ?? false,
    taxType,
  });

  return withDocumentNumber('QUOTATION', date, async (number, tx) => {
    const rows = buildQuotationItemRows(input.items, gst);
    const chargeRows = buildChargeRows(gst).map(({ quotationId: _q, ...rest }) => rest);
    const status: QuotationStatus = input.status && ['DRAFT', 'SENT'].includes(input.status) ? input.status : 'DRAFT';
    return tx.quotation.create({
      data: {
        businessId,
        number,
        customerId: input.customerId,
        date,
        validUntil: input.validUntil ? new Date(input.validUntil) : null,
        status,
        taxType,
        pricesIncludeTax: input.pricesIncludeTax ?? false,
        subject: input.subject?.trim() || null,
        projectName: input.projectName?.trim() || null,
        referenceNumber: input.referenceNumber?.trim() || null,
        subtotal: new Prisma.Decimal(gst.subtotal),
        discountTotal: new Prisma.Decimal(gst.discountTotal),
        overallDiscountType: overallDiscount.type,
        overallDiscountValue: new Prisma.Decimal(overallDiscount.value),
        overallDiscountTotal: new Prisma.Decimal(gst.overallDiscountTotal),
        taxableTotal: new Prisma.Decimal(gst.taxableTotal),
        cgstTotal: new Prisma.Decimal(gst.cgstTotal),
        sgstTotal: new Prisma.Decimal(gst.sgstTotal),
        igstTotal: new Prisma.Decimal(gst.igstTotal),
        freight: new Prisma.Decimal(gst.freight),
        chargesTotal: new Prisma.Decimal(gst.chargesTotal),
        chargesTaxTotal: new Prisma.Decimal(gst.chargesTaxTotal),
        roundOff: new Prisma.Decimal(gst.roundOff),
        grandTotal: new Prisma.Decimal(gst.grandTotal),
        notes: input.notes ?? null,
        terms: input.terms ?? null,
        paymentTerms: input.paymentTerms ?? null,
        deliveryTimeline: input.deliveryTimeline ?? null,
        warranty: input.warranty ?? null,
        additionalInstructions: input.additionalInstructions ?? null,
        pdfLanguage: input.pdfLanguage ?? 'EN',
        template: input.template ?? 'classic',
        customerSnapshot: {
          name: customer?.name ?? '',
          gstin: customer?.gstin ?? null,
          gstRegistered: customer?.gstRegistered ?? 'UNKNOWN',
          address: customer?.billingAddress ?? null,
          shippingAddress: customer?.shippingAddress ?? null,
          mobile: customer?.mobile ?? null,
          email: customer?.email ?? null,
          state: customer?.state ?? null,
          city: customer?.city ?? null,
          pincode: customer?.pincode ?? null,
          country: customer?.country ?? 'India',
        },
        companySnapshot: companySnapshotOf(company),
        publicToken: randomUUID(),
        items: { create: rows },
        charges: chargeRows.length ? { create: chargeRows } : undefined,
        // A quotation created directly as SENT still gets its original snapshot,
        // matching the DRAFT → SENT flow that captures it on the status change.
        revisions: status === 'SENT'
          ? {
              create: {
                revisionNumber: 0,
                summary: 'Original sent version',
                data: revisionSnapshot({ number, status: 'SENT', revisionNumber: 0 }, input),
              },
            }
          : undefined,
      },
      include: {
        items: { orderBy: { position: 'asc' } },
        charges: { orderBy: { position: 'asc' } },
        customer: true,
        revisions: true,
      },
    });
  });
}

export { createQuotation };

export async function updateQuotation(
  id: string,
  input: QuotationInput,
  businessId = currentBusinessId(),
  changedBy?: string,
) {
  const existing = await prisma.quotation.findFirst({
    where: { id, businessId, deletedAt: null },
    include: { items: { orderBy: { position: 'asc' } }, charges: { orderBy: { position: 'asc' } } },
  });
  if (!existing) throw notFound('Quotation');
  if (CONSUMED_STATUSES.includes(existing.status)) {
    throw new HttpError(409, `Quotation ${existing.number} is ${existing.status.toLowerCase()} and can no longer be edited. Duplicate it instead.`);
  }

  const { company, customer } = await resolveParties(input.customerId, null, businessId);
  const settings = await prisma.appSettings.findFirst();
  const gstEnabled = settings?.gstEnabled ?? true;
  const taxType = partyTaxType(company.stateCode, customer?.stateCode, gstEnabled);
  const overallDiscount = {
    type: input.overallDiscountType ?? 'NONE',
    value: input.overallDiscountValue ?? 0,
  };

  const gst = computeTotals({
    items: input.items,
    freight: input.freight,
    freightGstRate: input.freightGstRate,
    charges: input.charges,
    overallDiscount,
    roundOff: input.roundOff,
    pricesIncludeTax: input.pricesIncludeTax ?? false,
    taxType,
  });
  const rows = buildQuotationItemRows(input.items, gst);
  const chargeRows = buildChargeRows(gst).map(({ quotationId: _q, ...rest }) => rest);

  // A sent quotation that is edited creates a numbered revision snapshot.
  const nextRevision = existing.status === 'SENT' ? existing.revisionNumber + 1 : existing.revisionNumber;
  const getsRevision = existing.status === 'SENT';

  const updated = await prisma.$transaction(async (tx) => {
    const saved = await tx.quotation.update({
      where: { id: existing.id },
      data: {
        customerId: input.customerId,
        date: input.date ? new Date(input.date) : existing.date,
        validUntil: input.validUntil ? new Date(input.validUntil) : null,
        status: input.status && EDITABLE_STATUSES.includes(input.status) ? input.status : existing.status,
        taxType,
        pricesIncludeTax: input.pricesIncludeTax ?? false,
        subject: input.subject?.trim() || null,
        projectName: input.projectName?.trim() || null,
        referenceNumber: input.referenceNumber?.trim() || null,
        subtotal: new Prisma.Decimal(gst.subtotal),
        discountTotal: new Prisma.Decimal(gst.discountTotal),
        overallDiscountType: overallDiscount.type,
        overallDiscountValue: new Prisma.Decimal(overallDiscount.value),
        overallDiscountTotal: new Prisma.Decimal(gst.overallDiscountTotal),
        taxableTotal: new Prisma.Decimal(gst.taxableTotal),
        cgstTotal: new Prisma.Decimal(gst.cgstTotal),
        sgstTotal: new Prisma.Decimal(gst.sgstTotal),
        igstTotal: new Prisma.Decimal(gst.igstTotal),
        freight: new Prisma.Decimal(gst.freight),
        chargesTotal: new Prisma.Decimal(gst.chargesTotal),
        chargesTaxTotal: new Prisma.Decimal(gst.chargesTaxTotal),
        roundOff: new Prisma.Decimal(gst.roundOff),
        grandTotal: new Prisma.Decimal(gst.grandTotal),
        notes: input.notes ?? null,
        terms: input.terms ?? null,
        paymentTerms: input.paymentTerms ?? null,
        deliveryTimeline: input.deliveryTimeline ?? null,
        warranty: input.warranty ?? null,
        additionalInstructions: input.additionalInstructions ?? null,
        pdfLanguage: input.pdfLanguage ?? existing.pdfLanguage,
        template: input.template ?? existing.template,
        revisionNumber: getsRevision ? nextRevision : existing.revisionNumber,
        customerSnapshot: {
          name: customer?.name ?? '',
          gstin: customer?.gstin ?? null,
          gstRegistered: customer?.gstRegistered ?? 'UNKNOWN',
          address: customer?.billingAddress ?? null,
          shippingAddress: customer?.shippingAddress ?? null,
          mobile: customer?.mobile ?? null,
          email: customer?.email ?? null,
          state: customer?.state ?? null,
          city: customer?.city ?? null,
          pincode: customer?.pincode ?? null,
          country: customer?.country ?? 'India',
        },
        companySnapshot: companySnapshotOf(company),
        items: { deleteMany: {}, create: rows },
        charges: { deleteMany: {}, create: chargeRows },
      },
      include: {
        items: { orderBy: { position: 'asc' } },
        charges: { orderBy: { position: 'asc' } },
        customer: true,
        revisions: { orderBy: { revisionNumber: 'desc' } },
      },
    });

    if (getsRevision) {
      await tx.quotationRevision.create({
        data: {
          quotationId: existing.id,
          revisionNumber: nextRevision,
          summary: `Revision ${nextRevision} saved`,
          changedBy: changedBy ?? null,
          data: revisionSnapshot({ number: saved.number, status: saved.status, revisionNumber: nextRevision }, input),
        },
      });
    }

    // Version history in the audit trail keeps the full prior state for compliance.
    await tx.auditLog.create({
      data: {
        action: 'UPDATE',
        entity: 'Quotation',
        entityId: existing.id,
        summary: `Version history snapshot for ${existing.number}${getsRevision ? ` (revision ${nextRevision})` : ''}`,
        before: existing as unknown as Prisma.InputJsonValue,
        after: { input, gst } as unknown as Prisma.InputJsonValue,
      },
    });

    return saved;
  });

  return updated;
}

export async function setStatus(id: string, status: QuotationStatus, changedBy?: string, businessId = currentBusinessId()) {
  const existing = await prisma.quotation.findFirst({
    where: { id, businessId, deletedAt: null },
    include: { items: { orderBy: { position: 'asc' } }, charges: { orderBy: { position: 'asc' } }, revisions: true },
  });
  if (!existing) throw notFound('Quotation');
  if (existing.status === 'CONVERTED') throw new HttpError(409, 'Converted quotations cannot change status');

  return prisma.$transaction(async (tx) => {
    const updated = await tx.quotation.update({
      where: { id },
      data: {
        status,
        ...(status === 'ACCEPTED' || status === 'REJECTED' ? { respondedAt: new Date() } : {}),
      },
    });

    // Snapshot the initial version the first time a quotation is sent.
    if (status === 'SENT' && existing.revisions.length === 0) {
      const input: QuotationInput = {
        customerId: existing.customerId,
        date: existing.date,
        validUntil: existing.validUntil,
        status: 'SENT',
        pricesIncludeTax: existing.pricesIncludeTax,
        subject: existing.subject,
        projectName: existing.projectName,
        referenceNumber: existing.referenceNumber,
        overallDiscountType: existing.overallDiscountType as OverallDiscountType,
        overallDiscountValue: Number(existing.overallDiscountValue),
        items: existing.items.map((i) => ({
          productId: i.productId, name: i.name, description: i.description, hsnSac: i.hsnSac, unit: i.unit,
          quantity: Number(i.quantity), rate: Number(i.rate), discountPct: Number(i.discountPct),
          discountAmt: Number(i.discountAmt), gstRate: Number(i.gstRate),
          isOptional: i.isOptional, includeInTotal: i.includeInTotal,
        })),
        charges: existing.charges.map((c) => ({
          name: c.name, amount: Number(c.amount), isTaxable: c.isTaxable, gstRate: Number(c.gstRate),
        })),
        freight: Number(existing.freight),
        roundOff: Number(existing.roundOff) !== 0,
        notes: existing.notes,
        terms: existing.terms,
        paymentTerms: existing.paymentTerms,
        deliveryTimeline: existing.deliveryTimeline,
        warranty: existing.warranty,
        additionalInstructions: existing.additionalInstructions,
        pdfLanguage: existing.pdfLanguage as 'EN' | 'HI',
        template: existing.template,
      };
      await tx.quotationRevision.create({
        data: {
          quotationId: existing.id,
          revisionNumber: existing.revisionNumber,
          summary: 'Original sent version',
          changedBy: changedBy ?? null,
          data: revisionSnapshot({ number: existing.number, status, revisionNumber: existing.revisionNumber }, input),
        },
      });
    }

    return updated;
  });
}

export async function duplicate(id: string, businessId = currentBusinessId()) {
  const source = await prisma.quotation.findFirst({
    where: { id, businessId, deletedAt: null },
    include: { items: { orderBy: { position: 'asc' } }, charges: { orderBy: { position: 'asc' } }, customer: true },
  });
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
    isOptional: i.isOptional,
    includeInTotal: i.includeInTotal,
  }));
  return createQuotation({
    customerId: source.customerId,
    pricesIncludeTax: source.pricesIncludeTax,
    subject: source.subject,
    projectName: source.projectName,
    referenceNumber: source.referenceNumber,
    overallDiscountType: source.overallDiscountType as OverallDiscountType,
    overallDiscountValue: Number(source.overallDiscountValue),
    items,
    charges: source.charges.map((c) => ({
      name: c.name, amount: Number(c.amount), isTaxable: c.isTaxable, gstRate: Number(c.gstRate),
    })),
    freight: Number(source.freight),
    roundOff: Number(source.roundOff) !== 0,
    notes: source.notes,
    terms: source.terms,
    paymentTerms: source.paymentTerms,
    deliveryTimeline: source.deliveryTimeline,
    warranty: source.warranty,
    additionalInstructions: source.additionalInstructions,
    pdfLanguage: source.pdfLanguage as 'EN' | 'HI',
    template: source.template,
    status: 'DRAFT',
  }, businessId);
}

export async function remove(id: string, businessId = currentBusinessId()) {
  const existing = await prisma.quotation.findFirst({ where: { id, businessId, deletedAt: null } });
  if (!existing) throw notFound('Quotation');
  if (existing.status === 'CONVERTED') throw new HttpError(409, 'Converted quotations cannot be deleted');
  if (existing.status === 'DRAFT') {
    await prisma.quotation.delete({ where: { id } });
    return { deleted: true };
  }
  await prisma.quotation.update({ where: { id }, data: { deletedAt: new Date() } });
  return { archived: true };
}

export async function listRevisions(id: string, businessId = currentBusinessId()) {
  const quotation = await prisma.quotation.findFirst({ where: { id, businessId, deletedAt: null }, select: { id: true } });
  if (!quotation) throw notFound('Quotation');
  return prisma.quotationRevision.findMany({
    where: { quotationId: id },
    orderBy: { revisionNumber: 'desc' },
    select: { id: true, revisionNumber: true, summary: true, changedBy: true, changedAt: true, data: true },
  });
}

export async function restoreRevision(
  id: string,
  revisionId: string,
  businessId = currentBusinessId(),
  changedBy?: string,
) {
  const revision = await prisma.quotationRevision.findFirst({ where: { id: revisionId, quotationId: id } });
  if (!revision) throw notFound('Revision');
  const data = revision.data as unknown as { input?: QuotationInput };
  if (!data?.input) throw new HttpError(400, 'This revision cannot be restored');
  return updateQuotation(id, data.input, businessId, changedBy);
}

/** Public (token-gated) view used by the shareable customer page. */
export async function getPublicByToken(token: string) {
  const quotation = await prisma.quotation.findFirst({
    where: { publicToken: token, deletedAt: null },
    include: {
      items: { orderBy: { position: 'asc' } },
      charges: { orderBy: { position: 'asc' } },
      customer: { select: { name: true } },
    },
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
