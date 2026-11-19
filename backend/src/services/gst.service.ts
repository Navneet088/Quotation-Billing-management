import Decimal from 'decimal.js';

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

export type TaxType = 'INTRA_STATE' | 'INTER_STATE' | 'NONE';

export interface GstItemInput {
  quantity: number | string;
  rate: number | string;
  discountPct?: number | string;
  discountAmt?: number | string; // flat discount; used when discountPct is 0/absent
  gstRate: number | string;
}

export interface GstInput {
  items: GstItemInput[];
  taxType: TaxType;
  pricesIncludeTax?: boolean;
  freight?: number | string;
  freightGstRate?: number | string; // GST charged on freight; default 0
  roundOff?: boolean;
}

export interface GstItemResult {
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
  items: GstItemResult[];
  subtotal: string; // sum of gross (before discount)
  discountTotal: string;
  taxableTotal: string;
  cgstTotal: string;
  sgstTotal: string;
  igstTotal: string;
  freight: string;
  freightTax: string;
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

export function calculateGst(input: GstInput): GstResult {
  const taxType = input.taxType;
  const inclusive = !!input.pricesIncludeTax;

  const items: GstItemResult[] = input.items.map((it) => {
    const qty = D(it.quantity);
    const rate = D(it.rate);
    const gstRate = taxType === 'NONE' ? D(0) : D(it.gstRate);
    if (qty.isNegative() || rate.isNegative() || gstRate.isNegative()) {
      throw new Error('Quantity, rate and GST rate must not be negative');
    }
    const gross = r2(qty.mul(rate));
    const pct = D(it.discountPct);
    let discount = pct.gt(0) ? r2(gross.mul(pct).div(100)) : r2(D(it.discountAmt));
    if (discount.gt(gross)) throw new Error('Discount cannot exceed line amount');

    const afterDiscount = gross.minus(discount);
    // Inclusive pricing: the entered rate already contains GST, so back it out.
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

  const sum = (k: keyof GstItemResult) => items.reduce((a, i) => a.plus(i[k]), D(0));
  const freight = r2(D(input.freight));
  const freightRate = taxType === 'NONE' ? D(0) : D(input.freightGstRate);
  const freightTaxParts = splitTax(freight, freightRate, taxType);
  const freightTax = freightTaxParts.cgst.plus(freightTaxParts.sgst).plus(freightTaxParts.igst);

  const cgstTotal = sum('cgst').plus(freightTaxParts.cgst);
  const sgstTotal = sum('sgst').plus(freightTaxParts.sgst);
  const igstTotal = sum('igst').plus(freightTaxParts.igst);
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
    freightTax: freightTax.toFixed(2),
    roundOff: roundOff.toFixed(2),
    grandTotal: rounded.toFixed(2),
  };
}

/** Intra-state when both state codes are known and equal; inter-state when both known and different. */
export function determineTaxType(companyStateCode?: string | null, partyStateCode?: string | null): TaxType {
  if (!companyStateCode || !partyStateCode) return 'INTRA_STATE';
  return companyStateCode === partyStateCode ? 'INTRA_STATE' : 'INTER_STATE';
}
