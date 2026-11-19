import { describe, expect, it } from 'vitest';
import { calculateGst, determineTaxType } from './gst.service';

describe('calculateGst', () => {
  it('computes intra-state CGST/SGST for 18% exclusive pricing', () => {
    const r = calculateGst({ items: [{ quantity: 2, rate: 1000, gstRate: 18 }], taxType: 'INTRA_STATE', roundOff: false });
    expect(r.taxableTotal).toBe('2000.00');
    expect(r.cgstTotal).toBe('180.00');
    expect(r.sgstTotal).toBe('180.00');
    expect(r.igstTotal).toBe('0.00');
    expect(r.grandTotal).toBe('2360.00');
  });

  it('computes inter-state IGST', () => {
    const r = calculateGst({ items: [{ quantity: 1, rate: 1000, gstRate: 12 }], taxType: 'INTER_STATE', roundOff: false });
    expect(r.igstTotal).toBe('120.00');
    expect(r.cgstTotal).toBe('0.00');
    expect(r.grandTotal).toBe('1120.00');
  });

  it('applies percentage discount before tax', () => {
    const r = calculateGst({ items: [{ quantity: 1, rate: 1000, discountPct: 10, gstRate: 18 }], taxType: 'INTRA_STATE', roundOff: false });
    expect(r.discountTotal).toBe('100.00');
    expect(r.taxableTotal).toBe('900.00');
    expect(r.grandTotal).toBe('1062.00');
  });

  it('backs tax out of inclusive prices', () => {
    const r = calculateGst({ items: [{ quantity: 1, rate: 1180, gstRate: 18 }], taxType: 'INTRA_STATE', pricesIncludeTax: true, roundOff: false });
    expect(r.taxableTotal).toBe('1000.00');
    expect(r.grandTotal).toBe('1180.00');
  });

  it('keeps CGST + SGST equal to total tax on odd paise', () => {
    const r = calculateGst({ items: [{ quantity: 1, rate: 0.05, gstRate: 5 }, { quantity: 1, rate: 10.1, gstRate: 5 }], taxType: 'INTRA_STATE', roundOff: false });
    const total = Number(r.cgstTotal) + Number(r.sgstTotal);
    expect(Number(total.toFixed(2))).toBe(0.51);
  });

  it('adds freight and rounds off to the nearest rupee', () => {
    const r = calculateGst({ items: [{ quantity: 1, rate: 100.4, gstRate: 0 }], taxType: 'INTRA_STATE', freight: 50 });
    expect(r.grandTotal).toBe('150.00');
    expect(r.roundOff).toBe('-0.40');
  });

  it('avoids floating point drift (0.1 + 0.2 style)', () => {
    const r = calculateGst({ items: [{ quantity: 3, rate: 0.1, gstRate: 0 }], taxType: 'NONE', roundOff: false });
    expect(r.grandTotal).toBe('0.30');
  });

  it('charges no tax when taxType is NONE', () => {
    const r = calculateGst({ items: [{ quantity: 1, rate: 500, gstRate: 28 }], taxType: 'NONE', roundOff: false });
    expect(r.grandTotal).toBe('500.00');
  });

  it('rejects discounts larger than the line amount', () => {
    expect(() => calculateGst({ items: [{ quantity: 1, rate: 100, discountAmt: 150, gstRate: 18 }], taxType: 'INTRA_STATE' })).toThrow();
  });
});

describe('determineTaxType', () => {
  it('detects intra vs inter-state', () => {
    expect(determineTaxType('10', '10')).toBe('INTRA_STATE');
    expect(determineTaxType('10', '27')).toBe('INTER_STATE');
  });
});
