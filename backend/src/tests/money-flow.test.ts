/**
 * Integration tests against the real PostgreSQL database (DATABASE_URL from .env).
 * Each run creates a throwaway customer + documents, asserts money behaviour and
 * cleans up after itself. Document numbers consumed are never reused — that is
 * by design, so sequence counters may drift by the numbers these tests use.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import { nextDocumentNumber } from '../services/numbering.service';
import { createQuotation } from '../services/quotation.service';
import { convertQuotationToInvoice } from '../services/convert.service';
import { createReceipt, cancelReceipt, type ReceiptInput } from '../services/receipt.service';
import { HttpError } from '../utils/http';
import type { DocumentItemInput } from '../services/document.service';
import { DEFAULT_BUSINESS_ID } from '../config/tenant';

const STAMP = `TEST-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

let customerId: string;
let quotationId: string;
let invoiceId: string;

const items: DocumentItemInput[] = [
  { name: `${STAMP} widget`, unit: 'NOS', quantity: 2, rate: 1000, discountPct: 0, discountAmt: 0, gstRate: 18 },
];

beforeAll(async () => {
  const company = await prisma.companyProfile.findFirst();
  if (!company) throw new Error('CompanyProfile must exist for these tests');
  const customer = await prisma.customer.create({
    data: { name: `${STAMP} Pvt Ltd`, state: 'Delhi', stateCode: '07', businessId: DEFAULT_BUSINESS_ID },
  });
  customerId = customer.id;
});

afterAll(async () => {
  // A failed beforeAll leaves customerId undefined — never run an unfiltered delete.
  if (!customerId) return;
  // Children first, parents last. Sequences and the audit trail stay — consumed numbers are permanent by design.
  await prisma.paymentAllocation.deleteMany({ where: { invoice: { customerId } } });
  await prisma.paymentTransaction.deleteMany({ where: { customerId } });
  await prisma.paymentReceipt.deleteMany({ where: { customerId } });
  await prisma.invoice.deleteMany({ where: { customerId } });
  await prisma.quotation.deleteMany({ where: { customerId } });
  await prisma.customer.deleteMany({ where: { id: customerId } });
});

describe('document numbering', () => {
  it('hands out distinct sequential numbers under concurrent transactions', async () => {
    const [a, b, c] = await Promise.all([
      prisma.$transaction((tx) => nextDocumentNumber(tx, 'QUOTATION')),
      prisma.$transaction((tx) => nextDocumentNumber(tx, 'QUOTATION')),
      prisma.$transaction((tx) => nextDocumentNumber(tx, 'QUOTATION')),
    ]);
    const numbers = [a, b, c];
    expect(new Set(numbers).size).toBe(3);

    const tails = numbers.map((n) => Number(n.split('-').pop()));
    const sorted = [...tails].sort((x, y) => x - y);
    expect(sorted[1]).toBe(sorted[0] + 1);
    expect(sorted[2]).toBe(sorted[0] + 2);
  });
});

describe('quotation → invoice conversion', () => {
  it('creates an invoice that mirrors the quotation and marks it CONVERTED', async () => {
    const quotation = await createQuotation({
      customerId,
      status: 'SENT',
      items,
      roundOff: true,
    });
    quotationId = quotation.id;

    // 2 × 1000 @ 18% IGST (company MH → customer Delhi)
    expect(Number(quotation.grandTotal)).toBe(2360);
    expect(quotation.taxType).toBe('INTER_STATE');

    const invoice = await convertQuotationToInvoice(quotation.id);
    invoiceId = invoice.id;

    expect(Number(invoice.grandTotal)).toBe(Number(quotation.grandTotal));
    expect(invoice.taxType).toBe(quotation.taxType);
    expect(invoice.items).toHaveLength(1);
    expect(Number(invoice.items[0].rate)).toBe(1000);
    expect(invoice.quotationId).toBe(quotation.id);
    expect(Number(invoice.balanceDue)).toBe(Number(invoice.grandTotal));

    const after = await prisma.quotation.findUnique({ where: { id: quotation.id } });
    expect(after?.status).toBe('CONVERTED');
    expect(after?.convertedToId).toBe(invoice.id);

    // Double conversion is rejected.
    await expect(convertQuotationToInvoice(quotation.id)).rejects.toMatchObject({ status: 409 });
  });
});

describe('payments, allocations and cancellation', () => {
  it('records a partial payment, refuses over-allocation, and reverses on cancel', async () => {
    const invoice = await prisma.invoice.findUniqueOrThrow({ where: { id: invoiceId } });
    const total = Number(invoice.grandTotal); // 2360

    // Over-allocation attempt: more than balance due.
    const over: ReceiptInput = {
      customerId,
      mode: 'CASH',
      amount: total + 100,
      allocations: [{ invoiceId, amount: total + 100 }],
    };
    await expect(createReceipt(over)).rejects.toMatchObject({ status: 400 });
    // Also: allocation exceeding balance but within receipt total.
    await expect(
      createReceipt({ customerId, mode: 'CASH', amount: total, allocations: [{ invoiceId, amount: total + 1 }] }),
    ).rejects.toMatchObject({ status: 400 });

    // Allocation > receipt total.
    await expect(
      createReceipt({ customerId, mode: 'CASH', amount: 10, allocations: [{ invoiceId, amount: 20 }] }),
    ).rejects.toMatchObject({ status: 400 });

    // Partial payment: exactly half.
    const half = Math.round((total / 2) * 100) / 100;
    const receipt = await createReceipt({
      customerId,
      mode: 'UPI',
      amount: half,
      transactionRef: `${STAMP}-UPI`,
      allocations: [{ invoiceId, amount: half }],
    });
    expect(Number(receipt.unallocated)).toBe(0);

    let fresh = await prisma.invoice.findUniqueOrThrow({ where: { id: invoiceId } });
    expect(fresh.status).toBe('PARTIALLY_PAID');
    expect(Number(fresh.amountPaid)).toBeCloseTo(half, 2);
    expect(Number(fresh.balanceDue)).toBeCloseTo(total - half, 2);

    // Remainder payment closes the invoice.
    await createReceipt({ customerId, mode: 'CASH', amount: total - half, allocations: [{ invoiceId, amount: total - half }] });
    fresh = await prisma.invoice.findUniqueOrThrow({ where: { id: invoiceId } });
    expect(fresh.status).toBe('PAID');
    expect(Number(fresh.balanceDue)).toBeCloseTo(0, 2);

    // Further payments are refused on a settled invoice? (Still allowed as advance —
    // but allocating against a zero balance must fail.)
    await expect(
      createReceipt({ customerId, mode: 'CASH', amount: 1, allocations: [{ invoiceId, amount: 1 }] }),
    ).rejects.toMatchObject({ status: 400 });

    // Cancel the last receipt; status must fall back.
    const receipts = await prisma.paymentReceipt.findMany({
      where: { allocations: { some: { invoiceId } }, deletedAt: null, cancelledAt: null },
      orderBy: { createdAt: 'asc' },
    });
    expect(receipts).toHaveLength(2);
    await cancelReceipt(receipts[1].id);
    fresh = await prisma.invoice.findUniqueOrThrow({ where: { id: invoiceId } });
    expect(fresh.status).toBe('PARTIALLY_PAID');
    expect(Number(fresh.balanceDue)).toBeCloseTo(total - half, 2);

    // An unallocated advance receipt is allowed on a settled invoice.
    const advance = await createReceipt({ customerId, mode: 'CASH', amount: 500 });
    expect(Number(advance.unallocated)).toBe(500);
    await prisma.paymentReceipt.delete({ where: { id: advance.id } });
  });
});

describe('money safety', () => {
  it('stores decimals exactly (no float drift)', async () => {
    const quotation = await createQuotation({
      customerId,
      items: [
        { name: `${STAMP} 0.1+0.2 probe`, unit: 'NOS', quantity: 0.1, rate: 0.2, discountPct: 0, discountAmt: 0, gstRate: 0 },
        { name: `${STAMP} second`, unit: 'NOS', quantity: 1, rate: 10.1, discountPct: 0, discountAmt: 0, gstRate: 0 },
      ],
      roundOff: false,
    });
    // 0.1 × 0.2 = 0.02 exactly; 1 × 10.1 = 10.10 → total 10.12
    expect(Number(quotation.grandTotal)).toBe(10.12);
    await prisma.quotation.delete({ where: { id: quotation.id } });
  });
});

// Silence unused-import warnings if Prisma type isn't referenced at runtime.
void Prisma;
