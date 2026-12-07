import { Prisma, InvoiceStatus, PurchaseOrderStatus } from '@prisma/client';
import { prisma } from '../config/prisma';
import { currentBusinessId } from '../config/tenant';
import { refreshOverdueInvoices } from './invoice.service';
import { expireQuotations } from './quotation.service';
import { parseRangeDate } from './report.service';

const ACTIVE_INVOICE = { deletedAt: null, status: { notIn: ['DRAFT', 'CANCELLED'] as InvoiceStatus[] } };
const ACTIVE_PO = { deletedAt: null, status: { not: 'CANCELLED' as PurchaseOrderStatus } };

function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

function monthsAgo(n: number) {
  const d = new Date();
  d.setDate(1);
  d.setHours(0, 0, 0, 0);
  d.setMonth(d.getMonth() - n);
  return d;
}

async function monthlyTotals(table: 'Invoice' | 'PurchaseOrder' | 'PaymentReceipt', since: Date) {
  const amountColumn = table === 'PaymentReceipt' ? 'amount' : 'grandTotal';
  const rows = await prisma.$queryRaw<{ month: string; total: string }[]>`
    SELECT to_char(date_trunc('month', "date"), 'YYYY-MM') AS month, SUM(${Prisma.raw(`"${amountColumn}"`)})::text AS total
    FROM ${Prisma.raw(`"${table}"`)}
    WHERE "deletedAt" IS NULL AND "date" >= ${since}
      ${table === 'Invoice' ? Prisma.raw(`AND status NOT IN ('DRAFT','CANCELLED')`) : table === 'PurchaseOrder' ? Prisma.raw(`AND status <> 'CANCELLED'`) : Prisma.raw(``)}
    GROUP BY 1 ORDER BY 1`;
  return rows;
}

export interface DashboardRange {
  from?: string;
  to?: string;
}

export async function getDashboard(businessId = currentBusinessId(), range: DashboardRange = {}) {
  const today = startOfToday();
  const twelveMonthsAgo = monthsAgo(11);
  await Promise.all([refreshOverdueInvoices(), expireQuotations(businessId)]);

  const [
    quotationsToday,
    invoicesToday,
    pendingPaymentCount,
    totalCustomers,
    totalSuppliers,
    totalProducts,
    salesAgg,
    poAgg,
    outstandingAgg,
    overdueAgg,
    quotationsActive,
    quotationsAccepted,
    recentActivities,
  ] = await prisma.$transaction([
    prisma.quotation.count({ where: { businessId, deletedAt: null, date: { gte: today } } }),
    prisma.invoice.count({ where: { deletedAt: null, date: { gte: today } } }),
    prisma.invoice.count({ where: { ...ACTIVE_INVOICE, status: { in: ['UNPAID', 'PARTIALLY_PAID', 'OVERDUE'] } } }),
    prisma.customer.count({ where: { businessId, deletedAt: null } }),
    prisma.supplier.count({ where: { deletedAt: null } }),
    prisma.product.count({ where: { businessId, deletedAt: null } }),
    prisma.invoice.aggregate({ where: ACTIVE_INVOICE, _sum: { grandTotal: true }, _count: { _all: true } }),
    prisma.purchaseOrder.aggregate({ where: ACTIVE_PO, _sum: { grandTotal: true }, _count: { _all: true } }),
    prisma.invoice.aggregate({
      where: { deletedAt: null, status: { in: ['UNPAID', 'PARTIALLY_PAID', 'OVERDUE'] } },
      _sum: { balanceDue: true },
    }),
    prisma.invoice.count({ where: { ...ACTIVE_INVOICE, status: 'OVERDUE' } }),
    prisma.quotation.count({ where: { businessId, deletedAt: null, status: { in: ['DRAFT', 'SENT'] } } }),
    prisma.quotation.count({ where: { businessId, deletedAt: null, status: { in: ['ACCEPTED', 'CONVERTED'] } } }),
    prisma.auditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 12 }),
  ]);

  // Quotation-focused KPIs for the SRD v2 dashboard, optionally scoped to a date range.
  const quotationDateFilter = range.from || range.to
    ? {
        ...(range.from ? { gte: parseRangeDate(range.from) } : {}),
        ...(range.to ? { lte: parseRangeDate(range.to, true) } : {}),
      }
    : undefined;
  const quotationBase = { businessId, deletedAt: null as null, ...(quotationDateFilter ? { date: quotationDateFilter } : {}) };

  const [totalQuotations, totalQuotationValue, totalQuotationValueAll, quotationStatusGroups, recentQuotations, quotationMonthlyRows] = await Promise.all([
    prisma.quotation.count({ where: quotationBase }),
    // "Total value" intentionally excludes drafts: a draft is not a commitment
    // shown to the customer. This rule is printed under the dashboard KPI.
    prisma.quotation.aggregate({ where: { ...quotationBase, status: { not: 'DRAFT' } }, _sum: { grandTotal: true } }),
    prisma.quotation.aggregate({ where: quotationBase, _sum: { grandTotal: true } }),
    prisma.quotation.groupBy({
      by: ['status'],
      where: quotationBase,
      _count: { _all: true },
      _sum: { grandTotal: true },
    }),
    prisma.quotation.findMany({
      where: quotationBase,
      orderBy: { createdAt: 'desc' },
      take: 6,
      include: { customer: { select: { name: true } } },
    }),
    prisma.quotation.findMany({
      where: { businessId, deletedAt: null, status: { not: 'DRAFT' }, date: { gte: twelveMonthsAgo } },
      select: { date: true, grandTotal: true, status: true },
    }),
  ]);

  const quotationStatusCounts = { DRAFT: 0, SENT: 0, ACCEPTED: 0, REJECTED: 0, EXPIRED: 0 } as Record<string, number>;
  for (const row of quotationStatusGroups) {
    if (row.status in quotationStatusCounts) quotationStatusCounts[row.status] = row._count._all;
  }

  const [statusBreakdown, monthlySalesRows, purchasesMonthly, collectionsMonthly] = await Promise.all([
    prisma.invoice.groupBy({
      by: ['status'],
      where: { deletedAt: null },
      _count: { _all: true },
      _sum: { grandTotal: true },
      orderBy: { status: 'asc' },
    }),
    monthlyTotals('Invoice', twelveMonthsAgo),
    monthlyTotals('PurchaseOrder', twelveMonthsAgo),
    monthlyTotals('PaymentReceipt', twelveMonthsAgo),
  ]);

  const toSeries = (rows: { month: string; total: string }[]) => {
    const map = new Map(rows.map((r) => [r.month, Number(r.total)]));
    const out: { month: string; total: number }[] = [];
    for (let i = 11; i >= 0; i--) {
      const d = monthsAgo(i);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      out.push({ month: key, total: map.get(key) ?? 0 });
    }
    return out;
  };

  return {
    cards: {
      quotationsToday,
      invoicesToday,
      pendingPayments: pendingPaymentCount,
      totalCustomers,
      totalSuppliers,
      totalProducts,
      totalSales: salesAgg._sum.grandTotal ?? 0,
      invoiceCount: salesAgg._count._all,
      totalPurchaseOrders: poAgg._count._all,
      totalPurchases: poAgg._sum.grandTotal ?? 0,
      outstanding: outstandingAgg._sum.balanceDue ?? 0,
      overdueInvoices: overdueAgg,
      monthlyRevenue: Number(monthlySalesRows.filter((r) => r.month === currentMonthKey()).reduce((a, r) => a + Number(r.total), 0).toFixed(2)),
      activeQuotations: quotationsActive,
      acceptedQuotations: quotationsAccepted,
      conversionRate:
        quotationsActive + quotationsAccepted > 0
          ? Number(((quotationsAccepted / (quotationsActive + quotationsAccepted)) * 100).toFixed(1))
          : 0,
      totalQuotations,
      totalQuotationValue: totalQuotationValue._sum.grandTotal ?? 0,
      totalQuotationValueAll: totalQuotationValueAll._sum.grandTotal ?? 0,
      quotationStatusCounts,
    },
    charts: {
      monthlySales: toSeries(monthlySalesRows),
      monthlyPurchases: toSeries(purchasesMonthly),
      monthlyCollections: toSeries(collectionsMonthly),
      quotationMonthly: toSeries(
        quotationMonthlyRows.reduce<{ month: string; total: string }[]>((rows, row) => {
          const key = `${row.date.getFullYear()}-${String(row.date.getMonth() + 1).padStart(2, '0')}`;
          const existing = rows.find((r) => r.month === key);
          if (existing) existing.total = String(Number(existing.total) + Number(row.grandTotal));
          else rows.push({ month: key, total: String(row.grandTotal) });
          return rows;
        }, []),
      ),
      invoiceStatus: statusBreakdown.map((s) => ({ status: s.status, count: s._count._all, total: Number(s._sum.grandTotal ?? 0) })),
    },
    recentQuotations: recentQuotations.map((r) => ({
      id: r.id,
      number: r.number,
      date: r.date,
      validUntil: r.validUntil,
      status: r.status,
      grandTotal: r.grandTotal,
      subject: r.subject,
      customerName: r.customerSnapshot && typeof r.customerSnapshot === 'object'
        ? (r.customerSnapshot as { name?: string }).name ?? r.customer?.name ?? null
        : r.customer?.name ?? null,
    })),
    recentActivities,
  };
}

function currentMonthKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}
