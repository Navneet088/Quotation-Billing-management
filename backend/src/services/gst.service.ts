import Decimal from 'decimal.js';

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

export type TaxType = 'INTRA_STATE' | 'INTER_STATE' | 'NONE';

export interface GstItemInput {
  quantity: number | string;
  rate: number | string;
  discountPct?: number | string;
  discountAmt?: number | string; // flat discount; used when discountPct is 0/absent
  gstRate: number | string;
  /** Optional items are shown on the quotation but excluded from the payable total. */
  isOptional?: boolean;
  /** Optional items can be pulled into the total when the customer selects them. */
  includeInTotal?: boolean;
}

export interface GstChargeInput {
  name: string;
  amount: number | string;
  isTaxable?: boolean;
  gstRate?: number | string;
}

export type OverallDiscountType = 'NONE' | 'PERCENT' | 'AMOUNT';

export interface GstInput {
  items: GstItemInput[];
  taxType: TaxType;
  pricesIncludeTax?: boolean;
  freight?: number | string;
  freightGstRate?: number | string; // GST charged on freight; default 0
  /** Additional taxable/non-taxable charges (packing, installation, transport...). */
  charges?: GstChargeInput[];
  /** Discount applied on the taxable value after line discounts, allocated proportionally. */
  overallDiscount?: { type?: OverallDiscountType | null; value?: number | string | null } | null;
  roundOff?: boolean;
}

export interface GstItemResult {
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

export interface GstChargeResult {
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
  items: GstItemResult[];
  charges: GstChargeResult[];
  subtotal: string; // sum of gross (before discount)
  discountTotal: string; // line discounts only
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

const D = (v: number | string | undefined | null) => new Decimal(v ?? 0);
const r2 = (d: Decimal) => d.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

function splitTax(taxable: Decimal, rate: Decimal, taxType: TaxType) {
  if (taxType === 'NONE' || rate.isZero()) {
    return { cgst: D(0), sgst: D(0), igst: D(0) };
  }
  if (taxType === 'INTER_STATE') {
    return { cgst: D(0), sgst: D(0), igst: r2(taxable.mul(rate).div(100)) };
  }
  // Intra-state: compute total tax once, give CGST the floor-half and SGST the remainder so cgst+sgst === total tax.
  const total = r2(taxable.mul(rate).div(100));
  const cgst = total.div(2).toDecimalPlaces(2, Decimal.ROUND_DOWN);
  return { cgst, sgst: total.minus(cgst), igst: D(0) };
}

/** Resolves an overall discount against the taxable base, capped at the base. */
export function overallDiscountAmount(
  taxableBase: Decimal,
  discount?: GstInput['overallDiscount'],
): Decimal {
  if (!discount || !discount.type || discount.type === 'NONE') return D(0);
  const value = D(discount.value);
  if (value.lte(0)) return D(0);
  const amount = discount.type === 'PERCENT'
    ? r2(taxableBase.mul(value).div(100))
    : r2(value);
  return amount.gt(taxableBase) ? taxableBase : amount;
}

/**
 * Allocates a total discount proportionally across the given weights and makes
 * sure the parts add up exactly to the total (last non-zero weight absorbs the
 * rounding remainder).
 */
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

export function calculateGst(input: GstInput): GstResult {
  const taxType = input.taxType;
  const inclusive = !!input.pricesIncludeTax;

  // ── Line level: gross → line discount → taxable before overall discount ──
  const base = input.items.map((it) => {
    const qty = D(it.quantity);
    const rate = D(it.rate);
    const gstRate = taxType === 'NONE' ? D(0) : D(it.gstRate);
    if (qty.isNegative() || rate.isNegative() || gstRate.isNegative()) {
      throw new Error('Quantity, rate and GST rate must not be negative');
    }
    const gross = r2(qty.mul(rate));
    const pct = D(it.discountPct);
    const discount = pct.gt(0) ? r2(gross.mul(pct).div(100)) : r2(D(it.discountAmt));
    if (discount.gt(gross)) throw new Error('Discount cannot exceed line amount');

    const afterDiscount = gross.minus(discount);
    // Inclusive pricing: the entered rate already contains GST, so back it out.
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

  const items: GstItemResult[] = base.map((it, idx) => {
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
      isOptional: Boolean(it.included ? false : true),
      included: it.included,
    };
  });

  // ── Charges (freight is folded in as a charge for a single code path) ──
  const chargeInputs: GstChargeInput[] = [...(input.charges ?? [])];
  const freight = r2(D(input.freight));
  const freightRateRaw = taxType === 'NONE' ? D(0) : D(input.freightGstRate);
  const hasFreightCharge = chargeInputs.some((c) => /freight|transport|shipping/i.test(c.name));
  if (freight.gt(0) && !hasFreightCharge) {
    chargeInputs.push({ name: 'Freight', amount: freight.toFixed(2), isTaxable: freightRateRaw.gt(0), gstRate: freightRateRaw.toString() });
  }

  const charges: GstChargeResult[] = chargeInputs.map((c) => {
    const amount = r2(D(c.amount));
    if (amount.isNegative()) throw new Error('Charge amount must not be negative');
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
  const sumItems = (k: keyof GstItemResult) => includedItems.reduce((a, i) => a.plus(i[k] as string), D(0));
  const sumCharges = (k: keyof GstChargeResult) => charges.reduce((a, c) => a.plus(c[k] as string), D(0));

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
    freightTax: (freightCharge?.taxAmount ?? '0.00'),
    chargesTotal: chargesTotal.toFixed(2),
    chargesTaxTotal: chargesTaxTotal.toFixed(2),
    roundOff: roundOff.toFixed(2),
    grandTotal: rounded.toFixed(2),
  };
}

/** Intra-state when both state codes are known and equal; inter-state when both known and different. */
export function determineTaxType(companyStateCode?: string | null, partyStateCode?: string | null): TaxType {
  if (!companyStateCode || !partyStateCode) return 'INTRA_STATE';
  return companyStateCode === partyStateCode ? 'INTRA_STATE' : 'INTER_STATE';
}
