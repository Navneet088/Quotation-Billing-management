import Decimal from 'decimal.js';
import type { OverallDiscountType, TaxType } from '@/types/documents';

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
  isOptional?: boolean;
  includeInTotal?: boolean;
}

export interface ChargeInput {
  name: string;
  amount: number | string;
  isTaxable?: boolean;
  gstRate?: number | string;
}

export interface ItemResult {
  gross: string;
  discountAmt: string;
  overallDiscountAmt: string;
  taxable: string;
  gstRate: string;
  cgst: string;
  sgst: string;
  igst: string;
  total: string;
  isOptional: boolean;
  included: boolean;
}

export interface ChargeResult {
  name: string;
  amount: string;
  isTaxable: boolean;
  gstRate: string;
  cgst: string;
  sgst: string;
  igst: string;
  taxAmount: string;
  total: string;
}

export interface GstResult {
  items: ItemResult[];
  charges: ChargeResult[];
  subtotal: string;
  discountTotal: string;
  overallDiscountTotal: string;
  taxableTotal: string;
  cgstTotal: string;
  sgstTotal: string;
  igstTotal: string;
  freight: string;
  freightTax: string;
  chargesTotal: string;
  chargesTaxTotal: string;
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

/** Resolves an overall discount against the taxable base, capped at the base. */
export function overallDiscountAmount(
  taxableBase: Decimal,
  discount?: { type?: OverallDiscountType | null; value?: number | string | null } | null,
): Decimal {
  if (!discount || !discount.type || discount.type === 'NONE') return D(0);
  const value = D(discount.value);
  if (value.lte(0)) return D(0);
  const amount = discount.type === 'PERCENT' ? r2(taxableBase.mul(value).div(100)) : r2(value);
  return amount.gt(taxableBase) ? taxableBase : amount;
}

/** Splits a total proportionally and makes the parts add up exactly (remainder to last non-zero). */
export function allocateDiscount(total: Decimal, weights: Decimal[]): Decimal[] {
  const sum = weights.reduce((a, w) => a.plus(w), D(0));
  if (total.lte(0) || sum.lte(0)) return weights.map(() => D(0));

  const out: Decimal[] = [];
  let allocated = D(0);
  const nonZero = weights.map((w, i) => ({ w, i })).filter((x) => x.w.gt(0));
  const lastIndex = nonZero.length ? nonZero[nonZero.length - 1].i : -1;

  weights.forEach((w, i) => {
    if (i === lastIndex) {
      out[i] = total.minus(allocated);
    } else {
      const part = w.lte(0) ? D(0) : r2(total.mul(w).div(sum));
      out[i] = part;
      allocated = allocated.plus(part);
    }
  });
  return out;
}

export function calculateGst(input: {
  items: ItemInput[];
  taxType: TaxType;
  pricesIncludeTax?: boolean;
  freight?: number | string;
  freightGstRate?: number | string;
  charges?: ChargeInput[];
  overallDiscount?: { type?: OverallDiscountType | null; value?: number | string | null } | null;
  roundOff?: boolean;
}): GstResult {
  const taxType = input.taxType;
  const inclusive = !!input.pricesIncludeTax;

  const base = input.items.map((it) => {
    const qty = D(it.quantity);
    const rate = D(it.rate);
    const gstRate = taxType === 'NONE' ? D(0) : D(it.gstRate);
    const gross = r2(qty.mul(rate));
    const pct = D(it.discountPct);
    const discount = pct.gt(0) ? r2(gross.mul(pct).div(100)) : r2(D(it.discountAmt));
    const afterDiscount = gross.minus(discount);
    const taxableBefore = inclusive ? r2(afterDiscount.mul(100).div(D(100).plus(gstRate))) : afterDiscount;
    const included = !it.isOptional || it.includeInTotal === true;
    return { qty, rate, gstRate, gross, discount, taxableBefore, included };
  });

  const includedBase = base.reduce((a, i) => a.plus(i.included ? i.taxableBefore : D(0)), D(0));
  const overallTotal = overallDiscountAmount(includedBase, input.overallDiscount);
  const allocations = allocateDiscount(
    overallTotal,
    base.map((i) => (i.included ? i.taxableBefore : D(0))),
  );

  const items: ItemResult[] = base.map((it, idx) => {
    const allocation = it.included ? allocations[idx] : D(0);
    const taxable = it.taxableBefore.minus(allocation);
    const { cgst, sgst, igst } = splitTax(taxable, it.gstRate, taxType);
    const total = taxable.plus(cgst).plus(sgst).plus(igst);
    return {
      gross: it.gross.toFixed(2),
      discountAmt: it.discount.toFixed(2),
      overallDiscountAmt: allocation.toFixed(2),
      taxable: taxable.toFixed(2),
      gstRate: it.gstRate.toString(),
      cgst: cgst.toFixed(2),
      sgst: sgst.toFixed(2),
      igst: igst.toFixed(2),
      total: total.toFixed(2),
      isOptional: !it.included,
      included: it.included,
    };
  });

  const chargeInputs: ChargeInput[] = [...(input.charges ?? [])];
  const freight = r2(D(input.freight));
  const freightRateRaw = taxType === 'NONE' ? D(0) : D(input.freightGstRate);
  const hasFreightCharge = chargeInputs.some((c) => /freight|transport|shipping/i.test(c.name));
  if (freight.gt(0) && !hasFreightCharge) {
    chargeInputs.push({ name: 'Freight', amount: freight.toFixed(2), isTaxable: freightRateRaw.gt(0), gstRate: freightRateRaw.toString() });
  }

  const charges: ChargeResult[] = chargeInputs.map((c) => {
    const amount = r2(D(c.amount));
    const gstRate = taxType === 'NONE' ? D(0) : D(c.gstRate);
    const taxable = c.isTaxable !== false && gstRate.gt(0);
    const { cgst, sgst, igst } = taxable ? splitTax(amount, gstRate, taxType) : { cgst: D(0), sgst: D(0), igst: D(0) };
    const taxAmount = cgst.plus(sgst).plus(igst);
    return {
      name: c.name || 'Charge',
      amount: amount.toFixed(2),
      isTaxable: Boolean(taxable),
      gstRate: gstRate.toString(),
      cgst: cgst.toFixed(2),
      sgst: sgst.toFixed(2),
      igst: igst.toFixed(2),
      taxAmount: taxAmount.toFixed(2),
      total: amount.plus(taxAmount).toFixed(2),
    };
  });

  const includedItems = items.filter((i) => i.included);
  const sumItems = (k: keyof ItemResult) => includedItems.reduce((a, i) => a.plus(i[k] as string), D(0));
  const sumCharges = (k: keyof ChargeResult) => charges.reduce((a, c) => a.plus(c[k] as string), D(0));

  const chargesTaxTotal = sumCharges('taxAmount');
  const cgstTotal = sumItems('cgst').plus(sumCharges('cgst'));
  const sgstTotal = sumItems('sgst').plus(sumCharges('sgst'));
  const igstTotal = sumItems('igst').plus(sumCharges('igst'));
  const taxableTotal = sumItems('taxable');
  const chargesTotal = sumCharges('amount');
  const freightCharge = charges.find((c) => /freight|transport|shipping/i.test(c.name));

  const preRound = taxableTotal.plus(chargesTotal).plus(cgstTotal).plus(sgstTotal).plus(igstTotal);
  const rounded = input.roundOff === false ? preRound : preRound.toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
  const roundOff = rounded.minus(preRound);

  return {
    items,
    charges,
    subtotal: sumItems('gross').toFixed(2),
    discountTotal: sumItems('discountAmt').toFixed(2),
    overallDiscountTotal: overallTotal.toFixed(2),
    taxableTotal: taxableTotal.toFixed(2),
    cgstTotal: cgstTotal.toFixed(2),
    sgstTotal: sgstTotal.toFixed(2),
    igstTotal: igstTotal.toFixed(2),
    freight: freight.toFixed(2),
    freightTax: freightCharge?.taxAmount ?? '0.00',
    chargesTotal: chargesTotal.toFixed(2),
    chargesTaxTotal: chargesTaxTotal.toFixed(2),
    roundOff: roundOff.toFixed(2),
    grandTotal: rounded.toFixed(2),
  };
}

/** Intra-state when both codes known & equal; inter-state when both known & different. */
export function determineTaxType(companyStateCode?: string | null, partyStateCode?: string | null): TaxType {
  if (!companyStateCode || !partyStateCode) return 'INTRA_STATE';
  return companyStateCode === partyStateCode ? 'INTRA_STATE' : 'INTER_STATE';
}
