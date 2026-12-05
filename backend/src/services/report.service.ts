import { Prisma, InvoiceStatus, QuotationStatus } from '@prisma/client';
import { prisma } from '../config/prisma';
import { currentBusinessId } from '../config/tenant';

const ACTIVE_INVOICE = { deletedAt: null, status: { notIn: ['DRAFT', 'CANCELLED'] as InvoiceStatus[] } };

/** Last 12 months by default; explicit from/to win. `to` includes its whole day. */
export interface ReportRange {
  from: Date;
  to: Date;
}

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/** Date-only strings are parsed in LOCAL time (IST here), not UTC. */
export function parseRangeDate(value: string | Date, endOfDay = false): Date {
  if (value instanceof Date) return value;
  if (DATE_ONLY.test(value)) return new Date(`${value}T${endOfDay ? '23:59:59.999' : '00:00:00'}`);
  return new Date(value);
}

export function resolveRange(from?: Date | string, to?: Date | string): ReportRange {
  if (from && to) {
    const start = parseRangeDate(from);
    const end = parseRangeDate(to, true);
    if (!Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime()) && start <= end) {
      return { from: start, to: end };
    }
  }
  const start = new Date();
  start.setDate(1);
  start.setHours(0, 0, 0, 0);
  start.setMonth(start.getMonth() - 11);
  const end = new Date();
  end.setHours(23, 59, 59, 999);
  return { from: start, to: end };
}

function money(value: Prisma.Decimal | number | null | undefined): number {
  return Number(value ?? 0);
}

async function monthlyTotals(
  table: 'Quotation' | 'Invoice' | 'PaymentReceipt',
  range: ReportRange,
): Promise<{ month: string; total: string }[]> {
  const amountColumn = table === 'PaymentReceipt' ? 'amount' : 'grandTotal';
  const extraWhere =
    table === 'Quotation'
      ? Prisma.raw(`AND status NOT IN ('DRAFT','REJECTED')`)
      : table === 'Invoice'
        ? Prisma.raw(`AND status NOT IN ('DRAFT','CANCELLED')`)
        : Prisma.raw(`AND "cancelledAt" IS NULL`);
  const rows = await prisma.$queryRaw<{ month: string; total: string }[]>`
    SELECT to_char(date_trunc('month', "date"), 'YYYY-MM') AS month, SUM(${Prisma.raw(`"${amountColumn}"`)})::text AS total
    FROM ${Prisma.raw(`"${table}"`)}
    WHERE "deletedAt" IS NULL AND "date" >= ${range.from} AND "date" <= ${range.to}
      ${extraWhere}
    GROUP BY 1 ORDER BY 1`;
  return rows;
}

/** Continuous YYYY-MM keys across the requested range. */
function monthKeys(range: ReportRange): string[] {
  const keys: string[] = [];
  const cursor = new Date(range.from.getFullYear(), range.from.getMonth(), 1);
  const endKey = `${range.to.getFullYear()}-${String(range.to.getMonth() + 1).padStart(2, '0')}`;
  for (;;) {
    const key = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}`;
    keys.push(key);
    if (key === endKey) break;
    cursor.setMonth(cursor.getMonth() + 1);
  }
  return keys;
}

function toSeries(range: ReportRange, rows: { month: string; total: string }[]): { month: string; total: number }[] {
  const map = new Map(rows.map((r) => [r.month, Number(r.total)]));
  return monthKeys(range).map((month) => ({ month, total: map.get(month) ?? 0 }));
}

export async function getSalesReport(from?: Date | string, to?: Date | string) {
  const range = resolveRange(from, to);
  const inRange = { ...ACTIVE_INVOICE, date: { gte: range.from, lte: range.to } };

  const [
    quotedAgg,
    invoicedAgg,
    receivedAgg,
    outstandingAgg,
    expenseAgg,
    quotationCounts,
    statusRows,
    quotedMonthly,
    invoicedMonthly,
    receivedMonthly,
    topCustomers,
    outstandingInvoices,
  ] = await Promise.all([
    prisma.quotation.aggregate({
      where: { businessId: currentBusinessId(), deletedAt: null, status: { notIn: ['DRAFT', 'REJECTED'] as QuotationStatus[] }, date: { gte: range.from, lte: range.to } },
      _sum: { grandTotal: true },
      _count: { _all: true },
    }),
    prisma.invoice.aggregate({ where: inRange, _sum: { grandTotal: true }, _count: { _all: true } }),
    prisma.paymentReceipt.aggregate({
      where: { deletedAt: null, cancelledAt: null, date: { gte: range.from, lte: range.to } },
      _sum: { amount: true },
      _count: { _all: true },
    }),
    prisma.invoice.aggregate({
      where: { deletedAt: null, status: { in: ['UNPAID', 'PARTIALLY_PAID', 'OVERDUE'] as InvoiceStatus[] } },
      _sum: { balanceDue: true },
    }),
    prisma.expense.aggregate({ where: { date: { gte: range.from, lte: range.to } }, _sum: { amount: true }, _count: { _all: true } }),
    prisma.quotation.groupBy({
      by: ['status'],
      where: { businessId: currentBusinessId(), deletedAt: null, date: { gte: range.from, lte: range.to } },
      _count: { _all: true },
    }),
    prisma.invoice.groupBy({
      by: ['status'],
      where: { deletedAt: null, date: { gte: range.from, lte: range.to } },
      _count: { _all: true },
      _sum: { grandTotal: true },
      orderBy: { status: 'asc' },
    }),
    monthlyTotals('Quotation', range),
    monthlyTotals('Invoice', range),
    monthlyTotals('PaymentReceipt', range),
    // Top customers by invoiced value in range (top 8).
    prisma.$queryRaw<{ customerId: string; name: string; invoiceCount: number; total: string }[]>`
      SELECT i."customerId" AS "customerId",
             c.name AS name,
             COUNT(*)::int AS "invoiceCount",
             SUM(i."grandTotal")::text AS total
      FROM "Invoice" i
      JOIN "Customer" c ON c.id = i."customerId"
      WHERE i."deletedAt" IS NULL AND i.status NOT IN ('DRAFT','CANCELLED')
        AND i.date >= ${range.from} AND i.date <= ${range.to}
      GROUP BY i."customerId", c.name
      ORDER BY SUM(i."grandTotal") DESC
      LIMIT 8`,
    prisma.invoice.findMany({
      where: { deletedAt: null, status: { in: ['UNPAID', 'PARTIALLY_PAID', 'OVERDUE'] as InvoiceStatus[] } },
      select: {
        id: true, number: true, date: true, dueDate: true, status: true, grandTotal: true, balanceDue: true,
        customer: { select: { name: true } },
      },
      orderBy: { date: 'desc' },
      take: 50,
    }),
  ]);

  const quotedTotal = money(quotedAgg._sum.grandTotal);
  const invoicedTotal = money(invoicedAgg._sum.grandTotal);
  const receivedTotal = money(receivedAgg._sum.amount);
  const expensesTotal = money(expenseAgg._sum.amount);
  const acceptedQuotations = quotationCounts
    .filter((q) => q.status === 'ACCEPTED' || q.status === 'CONVERTED')
    .reduce((a, q) => a + q._count._all, 0);
  const totalQuotations = quotationCounts.reduce((a, q) => a + q._count._all, 0);

  return {
    range: { from: range.from, to: range.to },
    kpis: {
      quotedTotal,
      quotationCount: quotedAgg._count._all,
      invoicedTotal,
      invoiceCount: invoicedAgg._count._all,
      receivedTotal,
      receiptCount: receivedAgg._count._all,
      outstanding: money(outstandingAgg._sum.balanceDue),
      expensesTotal,
      expenseCount: expenseAgg._count._all,
      netProfit: invoicedTotal - expensesTotal,
      conversionRate: totalQuotations > 0 ? Number(((acceptedQuotations / totalQuotations) * 100).toFixed(1)) : 0,
    },
    charts: {
      monthly: (() => {
        const quoted = toSeries(range, quotedMonthly);
        const invoiced = toSeries(range, invoicedMonthly);
        const received = toSeries(range, receivedMonthly);
        return quoted.map((q, i) => ({
          month: q.month,
          quoted: q.total,
          invoiced: invoiced[i].total,
          received: received[i].total,
        }));
      })(),
      invoiceStatus: statusRows.map((s) => ({ status: s.status, count: s._count._all, total: money(s._sum.grandTotal) })),
      quotationStatus: quotationCounts.map((q) => ({ status: q.status, count: q._count._all })),
    },
    topCustomers,
    outstandingInvoices: outstandingInvoices.map((inv) => ({
      id: inv.id,
      number: inv.number,
      customerName: inv.customer?.name ?? '—',
      date: inv.date,
      dueDate: inv.dueDate,
      status: inv.status,
      grandTotal: money(inv.grandTotal),
      balanceDue: money(inv.balanceDue),
    })),
  };
}

export async function getGstReport(from?: Date | string, to?: Date | string) {
  const range = resolveRange(from, to);

  const [summaryRows, byMonth, byRate] = await Promise.all([
    prisma.invoice.aggregate({
      where: { ...ACTIVE_INVOICE, date: { gte: range.from, lte: range.to } },
      _sum: {
        taxableTotal: true,
        cgstTotal: true,
        sgstTotal: true,
        igstTotal: true,
        grandTotal: true,
      },
      _count: { _all: true },
    }),
    prisma.$queryRaw<{ month: string; taxable: string; cgst: string; sgst: string; igst: string; total: string }[]>`
      SELECT to_char(date_trunc('month', "date"), 'YYYY-MM') AS month,
             SUM("taxableTotal")::text AS taxable,
             SUM("cgstTotal")::text AS cgst,
             SUM("sgstTotal")::text AS sgst,
             SUM("igstTotal")::text AS igst,
             SUM("grandTotal")::text AS total
      FROM "Invoice"
      WHERE "deletedAt" IS NULL AND status NOT IN ('DRAFT','CANCELLED')
        AND "date" >= ${range.from} AND "date" <= ${range.to}
      GROUP BY 1 ORDER BY 1`,
    prisma.$queryRaw<{ gstRate: string; taxable: string; cgst: string; sgst: string; igst: string; lineCount: number }[]>`
      SELECT it."gstRate"::text AS "gstRate",
             SUM(it.taxable)::text AS taxable,
             SUM(it.cgst)::text AS cgst,
             SUM(it.sgst)::text AS sgst,
             SUM(it.igst)::text AS igst,
             COUNT(*)::int AS "lineCount"
      FROM "InvoiceItem" it
      JOIN "Invoice" i ON i.id = it."invoiceId"
      WHERE i."deletedAt" IS NULL AND i.status NOT IN ('DRAFT','CANCELLED')
        AND i."date" >= ${range.from} AND i."date" <= ${range.to}
      GROUP BY it."gstRate"
      ORDER BY it."gstRate" DESC`,
  ]);

  return {
    range: { from: range.from, to: range.to },
    summary: {
      invoiceCount: summaryRows._count._all,
      taxable: money(summaryRows._sum.taxableTotal),
      cgst: money(summaryRows._sum.cgstTotal),
      sgst: money(summaryRows._sum.sgstTotal),
      igst: money(summaryRows._sum.igstTotal),
      totalGst: money(summaryRows._sum.cgstTotal) + money(summaryRows._sum.sgstTotal) + money(summaryRows._sum.igstTotal),
      invoiced: money(summaryRows._sum.grandTotal),
    },
    byMonth: toSeries(range, byMonth).map((point) => {
      const row = byMonth.find((r) => r.month === point.month);
      return {
        month: point.month,
        taxable: Number(row?.taxable ?? 0),
        cgst: Number(row?.cgst ?? 0),
        sgst: Number(row?.sgst ?? 0),
        igst: Number(row?.igst ?? 0),
        total: Number(row?.total ?? 0),
      };
    }),
    byRate: byRate.map((r) => ({
      gstRate: Number(r.gstRate),
      taxable: Number(r.taxable),
      cgst: Number(r.cgst),
      sgst: Number(r.sgst),
      igst: Number(r.igst),
      lineCount: r.lineCount,
    })),
  };
}

export async function getExpensesReport(from?: Date | string, to?: Date | string) {
  const range = resolveRange(from, to);
  const inRange = { date: { gte: range.from, lte: range.to } };

  const [byCategory, byMonthRaw, totalAgg] = await Promise.all([
    prisma.expense.groupBy({
      by: ['category'],
      where: inRange,
      _sum: { amount: true, gstAmount: true },
      _count: { _all: true },
      orderBy: { _sum: { amount: 'desc' } },
    }),
    prisma.$queryRaw<{ month: string; total: string; gst: string }[]>`
      SELECT to_char(date_trunc('month', "date"), 'YYYY-MM') AS month,
             SUM(amount)::text AS total,
             SUM("gstAmount")::text AS gst
      FROM "Expense"
      WHERE "date" >= ${range.from} AND "date" <= ${range.to}
      GROUP BY 1 ORDER BY 1`,
    prisma.expense.aggregate({ where: inRange, _sum: { amount: true, gstAmount: true }, _count: { _all: true } }),
  ]);

  return {
    range: { from: range.from, to: range.to },
    total: money(totalAgg._sum.amount),
    gstTotal: money(totalAgg._sum.gstAmount),
    count: totalAgg._count._all,
    byCategory: byCategory.map((c) => ({
      category: c.category,
      amount: money(c._sum.amount),
      gst: money(c._sum.gstAmount),
      count: c._count._all,
    })),
    byMonth: toSeries(range, byMonthRaw).map((point) => ({
      month: point.month,
      total: point.total,
      gst: Number(byMonthRaw.find((r) => r.month === point.month)?.gst ?? 0),
    })),
  };
}
