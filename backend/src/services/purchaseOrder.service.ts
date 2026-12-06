import { Prisma, PurchaseOrderStatus } from '@prisma/client';
import { prisma } from '../config/prisma';
import { HttpError, notFound } from '../utils/http';
import { ListQuery, skipTake, paginated } from '../utils/pagination';
import {
  buildItemRows, computeTotals, partyTaxType, resolveParties, withDocumentNumber,
  type DocumentItemInput,
} from './document.service';

const EDITABLE_STATUSES: PurchaseOrderStatus[] = ['OPEN'];

export interface PurchaseOrderInput {
  supplierId: string;
  date?: string | Date;
  expectedDelivery?: string | Date | null;
  status?: PurchaseOrderStatus;
  items: DocumentItemInput[];
  freight?: number;
  freightGstRate?: number;
  roundOff?: boolean;
  notes?: string | null;
  terms?: string | null;
}

export async function list(q: ListQuery & { status?: string; supplierId?: string }) {
  const where: Prisma.PurchaseOrderWhereInput = { deletedAt: null };
  if (q.q) {
    where.OR = [
      { number: { contains: q.q } },
      { supplier: { name: { contains: q.q, mode: 'insensitive' } } },
    ];
  }
  if (q.status) where.status = q.status as PurchaseOrderStatus;
  if (q.supplierId) where.supplierId = q.supplierId;

  const [items, total] = await prisma.$transaction([
    prisma.purchaseOrder.findMany({ where, orderBy: { createdAt: q.order }, ...skipTake(q), include: { supplier: { select: { name: true } } } }),
    prisma.purchaseOrder.count({ where }),
  ]);
  return paginated(items, total, q);
}

export async function getById(id: string) {
  const po = await prisma.purchaseOrder.findFirst({
    where: { id, deletedAt: null },
    include: { items: { orderBy: { position: 'asc' } }, supplier: true },
  });
  if (!po) throw notFound('Purchase order');
  return po;
}

async function compute(input: PurchaseOrderInput) {
  const { company, supplier } = await resolveParties(undefined, input.supplierId);
  const settings = await prisma.appSettings.findFirst();
  const gstEnabled = settings?.gstEnabled ?? true;
  const taxType = partyTaxType(company.stateCode, supplier?.stateCode, gstEnabled);
  const gst = computeTotals({
    items: input.items, freight: input.freight, freightGstRate: input.freightGstRate,
    roundOff: input.roundOff, pricesIncludeTax: false, taxType,
  });
  return { company, supplier, taxType, gst };
}

export async function createPurchaseOrder(input: PurchaseOrderInput) {
  const { company, supplier, taxType, gst } = await compute(input);
  const date = input.date ? new Date(input.date) : new Date();
  return withDocumentNumber('PURCHASE_ORDER', date, async (number, tx) => {
    return tx.purchaseOrder.create({
      data: {
        number,
        supplierId: input.supplierId,
        date,
        expectedDelivery: input.expectedDelivery ? new Date(input.expectedDelivery) : null,
        status: 'OPEN',
        taxType,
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
        supplierSnapshot: {
          name: supplier?.name ?? '', gstin: supplier?.gstin ?? null,
          address: supplier?.address ?? null, mobile: supplier?.mobile ?? null, email: supplier?.email ?? null,
          state: supplier?.state ?? null,
        } as unknown as Prisma.InputJsonValue,
        companySnapshot: {
          name: company.name, gstin: company.gstin, pan: company.pan, address: company.address,
          city: company.city, state: company.state, stateCode: company.stateCode, pincode: company.pincode,
          mobile: company.mobile, email: company.email, website: company.website,
          bankName: company.bankName, accountNumber: company.accountNumber,
          ifsc: company.ifsc, upiId: company.upiId, logoPath: company.logoPath, signaturePath: company.signaturePath,
          termsConditions: company.termsConditions,
        } as unknown as Prisma.InputJsonValue,
        items: { create: buildItemRows(input.items, gst) },
      },
      include: { items: { orderBy: { position: 'asc' } }, supplier: true },
    });
  });
}

export async function updatePurchaseOrder(id: string, input: PurchaseOrderInput) {
  const existing = await prisma.purchaseOrder.findFirst({ where: { id, deletedAt: null } });
  if (!existing) throw notFound('Purchase order');
  if (!EDITABLE_STATUSES.includes(existing.status)) {
    throw new HttpError(409, `Purchase order ${existing.number} is ${existing.status.toLowerCase()} and can no longer be edited.`);
  }
  const { taxType, gst } = await compute(input);
  return prisma.purchaseOrder.update({
    where: { id },
    data: {
      supplierId: input.supplierId,
      date: input.date ? new Date(input.date) : existing.date,
      expectedDelivery: input.expectedDelivery ? new Date(input.expectedDelivery) : null,
      taxType,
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
    include: { items: { orderBy: { position: 'asc' } }, supplier: true },
  });
}

export async function setStatus(id: string, status: PurchaseOrderStatus) {
  const existing = await prisma.purchaseOrder.findFirst({ where: { id, deletedAt: null } });
  if (!existing) throw notFound('Purchase order');
  return prisma.purchaseOrder.update({ where: { id }, data: { status } });
}

export async function duplicate(id: string) {
  const source = await prisma.purchaseOrder.findFirst({ where: { id, deletedAt: null }, include: { items: true } });
  if (!source) throw notFound('Purchase order');
  const items: DocumentItemInput[] = source.items.map((i) => ({
    productId: i.productId, name: i.name, description: i.description, hsnSac: i.hsnSac, unit: i.unit,
    quantity: Number(i.quantity), rate: Number(i.rate), discountPct: Number(i.discountPct),
    discountAmt: Number(i.discountAmt), gstRate: Number(i.gstRate),
  }));
  return createPurchaseOrder({
    supplierId: source.supplierId, items,
    freight: Number(source.freight), roundOff: Number(source.roundOff) !== 0,
    notes: source.notes, terms: source.terms,
  });
}

export async function remove(id: string) {
  const existing = await prisma.purchaseOrder.findFirst({ where: { id, deletedAt: null } });
  if (!existing) throw notFound('Purchase order');
  if (existing.status === 'OPEN') {
    await prisma.purchaseOrder.delete({ where: { id } });
    return { deleted: true };
  }
  await prisma.purchaseOrder.update({ where: { id }, data: { deletedAt: new Date() } });
  return { archived: true };
}
