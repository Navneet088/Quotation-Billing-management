import Decimal from 'decimal.js';
import type { TaxType } from '@/types/documents';

// Mirrors backend/src/services/gst.service.ts so the live preview always
// matches what the server will persist. Decimal.js with 28-digit precision
// and ROUND_HALF_UP avoids the 0.1 + 0.2 float drift entirely.
Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

const D = (v: number | string | undefined | null) => new Decimal(v ?? 0);
const r2 = (d: Decimal) => d.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

export interface ItemInput {
  quantity: number | string;
  rate: number | string;
  discountPct?: number | string;
  discountAmt?: number | string;
  gstRate: number | string;
}

export interface ItemResult {
  gross: string;
  discountAmt: string;
  taxable: string;
  gstRate: string;
  cgst: string;
  sgst: string;
  igst: string;
  total: string;
}

export interface GstResult {
  items: ItemResult[];
  subtotal: string;
  discountTotal: string;
  taxableTotal: string;
  cgstTotal: string;
  sgstTotal: string;
  igstTotal: string;
  freight: string;
  roundOff: string;
  grandTotal: string;
}

function splitTax(taxable: Decimal, rate: Decimal, taxType: TaxType) {
  if (taxType === 'NONE' || rate.isZero()) return { cgst: D(0), sgst: D(0), igst: D(0) };
  if (taxType === 'INTER_STATE') {
    return { cgst: D(0), sgst: D(0), igst: r2(taxable.mul(rate).div(100)) };
  }
  const total = r2(taxable.mul(rate).div(100));
  const cgst = total.div(2).toDecimalPlaces(2, Decimal.ROUND_DOWN);
  return { cgst, sgst: total.minus(cgst), igst: D(0) };
}

export function calculateGst(input: {
  items: ItemInput[];
  taxType: TaxType;
  pricesIncludeTax?: boolean;
  freight?: number | string;
  freightGstRate?: number | string;
  roundOff?: boolean;
}): GstResult {
  const taxType = input.taxType;
  const inclusive = !!input.pricesIncludeTax;

  const items: ItemResult[] = input.items.map((it) => {
    const qty = D(it.quantity);
    const rate = D(it.rate);
    const gstRate = taxType === 'NONE' ? D(0) : D(it.gstRate);
    const gross = r2(qty.mul(rate));
    const pct = D(it.discountPct);
    const discount = pct.gt(0) ? r2(gross.mul(pct).div(100)) : r2(D(it.discountAmt));
    const afterDiscount = gross.minus(discount);
    const taxable = inclusive ? r2(afterDiscount.mul(100).div(D(100).plus(gstRate))) : afterDiscount;
    const { cgst, sgst, igst } = splitTax(taxable, gstRate, taxType);
    const total = taxable.plus(cgst).plus(sgst).plus(igst);
    return {
      gross: gross.toFixed(2),
      discountAmt: discount.toFixed(2),
      taxable: taxable.toFixed(2),
      gstRate: gstRate.toString(),
      cgst: cgst.toFixed(2),
      sgst: sgst.toFixed(2),
      igst: igst.toFixed(2),
      total: total.toFixed(2),
    };
  });

  const sum = (k: keyof ItemResult) => items.reduce((a, i) => a.plus(i[k]), D(0));
  const freight = r2(D(input.freight));
  const freightRate = taxType === 'NONE' ? D(0) : D(input.freightGstRate);
  const freightTax = splitTax(freight, freightRate, taxType);

  const cgstTotal = sum('cgst').plus(freightTax.cgst);
  const sgstTotal = sum('sgst').plus(freightTax.sgst);
  const igstTotal = sum('igst').plus(freightTax.igst);
  const taxableTotal = sum('taxable');

  const preRound = taxableTotal.plus(freight).plus(cgstTotal).plus(sgstTotal).plus(igstTotal);
  const rounded = input.roundOff === false ? preRound : preRound.toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
  const roundOff = rounded.minus(preRound);

  return {
    items,
    subtotal: sum('gross').toFixed(2),
    discountTotal: sum('discountAmt').toFixed(2),
    taxableTotal: taxableTotal.toFixed(2),
    cgstTotal: cgstTotal.toFixed(2),
    sgstTotal: sgstTotal.toFixed(2),
    igstTotal: igstTotal.toFixed(2),
    freight: freight.toFixed(2),
    roundOff: roundOff.toFixed(2),
    grandTotal: rounded.toFixed(2),
  };
}

/** Intra-state when both codes known & equal; inter-state when both known & different. */
export function determineTaxType(companyStateCode?: string | null, partyStateCode?: string | null): TaxType {
  if (!companyStateCode || !partyStateCode) return 'INTRA_STATE';
  return companyStateCode === partyStateCode ? 'INTRA_STATE' : 'INTER_STATE';
}
