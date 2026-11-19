import { randomUUID } from 'crypto';
import { Prisma } from '@prisma/client';
import { prisma, runTransaction } from '../config/prisma';
import { HttpError } from '../utils/http';
import { calculateGst, determineTaxType } from './gst.service';
import { nextDocumentNumber } from './numbering.service';
import { getProfile } from './company.service';
import { ListQuery, skipTake } from '../utils/pagination';

export interface DocumentItemInput {
  productId?: string | null;
  name: string;
  description?: string | null;
  hsnSac?: string | null;
  unit?: string;
  quantity: number;
  rate: number;
  discountPct?: number;
  discountAmt?: number;
  gstRate: number;
}

interface ComputeTotalsInput {
  items: DocumentItemInput[];
  freight?: number;
  freightGstRate?: number;
  roundOff?: boolean;
  pricesIncludeTax: boolean;
  taxType: 'INTRA_STATE' | 'INTER_STATE' | 'NONE';
}

export function computeTotals(input: ComputeTotalsInput) {
  return calculateGst({
    items: input.items,
    taxType: input.taxType,
    pricesIncludeTax: input.pricesIncludeTax,
    freight: input.freight,
    freightGstRate: input.freightGstRate,
    roundOff: input.roundOff,
  });
}

/** Builds per-line item rows (with product snapshots) from computed GST output. */
export function buildItemRows(
  items: DocumentItemInput[],
  gst: ReturnType<typeof calculateGst>,
) {
  return items.map((it, i) => {
    const g = gst.items[i];
    return {
      productId: it.productId ?? null,
      position: i,
      name: it.name,
      description: it.description ?? null,
      hsnSac: it.hsnSac ?? null,
      unit: it.unit ?? 'NOS',
      quantity: new Prisma.Decimal(it.quantity),
      rate: new Prisma.Decimal(it.rate),
      discountPct: new Prisma.Decimal(it.discountPct ?? 0),
      discountAmt: new Prisma.Decimal(g.discountAmt),
      gstRate: new Prisma.Decimal(g.gstRate),
      taxable: new Prisma.Decimal(g.taxable),
      cgst: new Prisma.Decimal(g.cgst),
      sgst: new Prisma.Decimal(g.sgst),
      igst: new Prisma.Decimal(g.igst),
      total: new Prisma.Decimal(g.total),
    };
  });
}

export async function resolveParties(customerId?: string | null, supplierId?: string | null) {
  const company = await getProfile();
  const customer = customerId ? await prisma.customer.findFirst({ where: { id: customerId, deletedAt: null } }) : null;
  const supplier = supplierId ? await prisma.supplier.findFirst({ where: { id: supplierId, deletedAt: null } }) : null;
  if (customerId && !customer) throw new HttpError(400, 'Customer not found');
  if (supplierId && !supplier) throw new HttpError(400, 'Supplier not found');
  return { company, customer, supplier };
}

export function partyTaxType(
  companyStateCode: string | null | undefined,
  partyStateCode: string | null | undefined,
  gstEnabled: boolean,
) {
  if (!gstEnabled) return 'NONE' as const;
  return determineTaxType(companyStateCode, partyStateCode);
}

/** Allocates a document number + creates the record inside one transaction (duplicate-safe). */
export async function withDocumentNumber<T>(
  docType: Parameters<typeof nextDocumentNumber>[1],
  date: Date,
  fn: (number: string) => Promise<T>,
): Promise<T> {
  return runTransaction(async (tx) => {
    const number = await nextDocumentNumber(tx, docType, date);
    return fn(number);
  });
}

export function listWhere(q: ListQuery & { status?: string; customerId?: string; dateFrom?: Date; dateTo?: Date }): Record<string, unknown> {
  return {};
}

export { randomUUID };
