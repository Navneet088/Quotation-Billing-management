import { InvoiceStatus, PurchaseOrderStatus } from '@prisma/client';
import { prisma } from '../config/prisma';
import { bucketByMonth, lastMonthKeys, startOfMonthsAgo } from '../utils/months';

const num = (d: { toNumber(): number } | null | undefined) => (d ? d.toNumber() : 0);

const BILLABLE: InvoiceStatus[] = ['UNPAID', 'PARTIALLY_PAID', 'PAID', 'OVERDUE'];
const OWING: InvoiceStatus[] = ['UNPAID', 'PARTIALLY_PAID', 'OVERDUE'];
const ACTIVE_PO: PurchaseOrderStatus[] = ['OPEN', 'CLOSED'];

export async function getDashboard(now = new Date()) {
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const endToday = new Date(startToday.getTime() + 24 * 60 * 60 * 1000);
  const today = { gte: startToday, lt: endToday };
  const windowStart = startOfMonthsAgo(12, now);
  const months = lastMonthKeys(12, now);

  const [
    quotationsToday,
    invoicesToday,
    customers,
    suppliers,
    sales,
    purchases,
    owing,
    overdue,
    recentActivity,
    invoiceRows,
    poRows,
    receiptRows,
    quotationByStatus,
  ] = await Promise.all([
    prisma.quotation.count({ where: { deletedAt: null, date: today } }),
    prisma.invoice.count({ where: { deletedAt: null, date: today, status: { in: BILLABLE } } }),
    prisma.customer.count({ where: { deletedAt: null } }),
    prisma.supplier.count({ where: { deletedAt: null } }),
    prisma.invoice.aggregate({ where: { deletedAt: null, status: { in: BILLABLE } }, _sum: { grandTotal: true } }),
    prisma.purchaseOrder.aggregate({ where: { deletedAt: null, status: { in: ACTIVE_PO } }, _sum: { grandTotal: true } }),
    prisma.invoice.aggregate({
      where: { deletedAt: null, status: { in: OWING } },
      _sum: { balanceDue: true },
      _count: true,
    }),
    prisma.invoice.aggregate({
      where: { deletedAt: null, status: { in: OWING }, dueDate: { lt: startToday }, balanceDue: { gt: 0 } },
      _sum: { balanceDue: true },
      _count: true,
    }),
    prisma.auditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 10, select: { id: true, action: true, entity: true, summary: true, createdAt: true } }),
    prisma.invoice.findMany({ where: { deletedAt: null, status: { in: BILLABLE }, date: { gte: windowStart } }, select: { date: true, grandTotal: true } }),
    prisma.purchaseOrder.findMany({ where: { deletedAt: null, status: { in: ACTIVE_PO }, date: { gte: windowStart } }, select: { date: true, grandTotal: true } }),
    prisma.paymentReceipt.findMany({ where: { deletedAt: null, cancelledAt: null, date: { gte: windowStart } }, select: { date: true, amount: true } }),
    prisma.quotation.groupBy({ by: ['status'], where: { deletedAt: null }, _count: true }),
  ]);

  const statusCounts = Object.fromEntries(quotationByStatus.map((q) => [q.status, q._count])) as Record<string, number>;
  const get = (s: string) => statusCounts[s] ?? 0;
  const sentOut = get('SENT') + get('ACCEPTED') + get('REJECTED') + get('EXPIRED') + get('CONVERTED');

  return {
    generatedAt: now.toISOString(),
    totals: {
      quotationsToday,
      invoicesToday,
      totalSales: num(sales._sum.grandTotal),
      totalPurchases: num(purchases._sum.grandTotal),
      totalCustomers: customers,
      totalSuppliers: suppliers,
      pendingPayments: { count: owing._count, amount: num(owing._sum.balanceDue) },
      overdue: { count: overdue._count, amount: num(overdue._sum.balanceDue) },
      outstandingBalance: num(owing._sum.balanceDue),
    },
    monthly: {
      months,
      sales: bucketByMonth(invoiceRows, months, (r) => r.date, (r) => num(r.grandTotal)),
      purchases: bucketByMonth(poRows, months, (r) => r.date, (r) => num(r.grandTotal)),
      collections: bucketByMonth(receiptRows, months, (r) => r.date, (r) => num(r.amount)),
    },
    quotationConversion: {
      byStatus: statusCounts,
      // Converted share of quotations that actually left draft; null until one has been sent.
      rate: sentOut > 0 ? Math.round((get('CONVERTED') / sentOut) * 1000) / 10 : null,
    },
    recentActivity,
  };
}
