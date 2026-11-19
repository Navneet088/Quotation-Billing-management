import { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import { ListQuery, skipTake } from '../utils/pagination';

const ACTIVE_INVOICE_STATUSES: Prisma.EnumInvoiceStatusFilter['in'] = ['UNPAID', 'PARTIALLY_PAID', 'OVERDUE'];

function buildWhere(q: ListQuery): Prisma.CustomerWhereInput {
  const where: Prisma.CustomerWhereInput = { deletedAt: null };
  if (q.q) {
    where.OR = [
      { name: { contains: q.q, mode: 'insensitive' } },
      { mobile: { contains: q.q } },
      { email: { contains: q.q } },
      { gstin: { contains: q.q } },
      { city: { contains: q.q, mode: 'insensitive' } },
    ];
  }
  return where;
}

export async function list(q: ListQuery) {
  const where = buildWhere(q);
  const orderBy: Prisma.CustomerOrderByWithRelationInput =
    q.sort === 'name' ? { name: q.order } : q.sort === 'name_desc' ? { name: 'desc' } : { createdAt: q.order };

  const [items, total, dues, docCounts] = await prisma.$transaction([
    prisma.customer.findMany({ where, orderBy, ...skipTake(q) }),
    prisma.customer.count({ where }),
    prisma.invoice.groupBy({
      by: ['customerId'],
      where: { deletedAt: null, status: { in: ACTIVE_INVOICE_STATUSES } },
      _sum: { balanceDue: true },
      orderBy: { customerId: 'asc' },
    }),
    prisma.customer.findMany({ where, ...skipTake(q), select: { id: true, _count: { select: { invoices: true, quotations: true, receipts: true } } } }),
  ]);

  const dueMap = new Map(dues.map((d) => [d.customerId, Number(d._sum?.balanceDue ?? 0)]));
  const countMap = new Map(docCounts.map((c) => [c.id, c._count]));

  return items.map((c) => ({
    ...c,
    outstanding: dueMap.get(c.id) ?? 0,
    invoiceCount: countMap.get(c.id)?.invoices ?? 0,
    quotationCount: countMap.get(c.id)?.quotations ?? 0,
    receiptCount: countMap.get(c.id)?.receipts ?? 0,
  }));
}

export async function getById(id: string) {
  const customer = await prisma.customer.findFirst({ where: { id, deletedAt: null } });
  if (!customer) return null;

  const [invoiceAgg, receiptAgg, quotations, invoices, receipts, creditNotes, transactions] = await prisma.$transaction([
    prisma.invoice.aggregate({
      where: { customerId: id, deletedAt: null, status: { notIn: ['DRAFT', 'CANCELLED'] } },
      _sum: { grandTotal: true, amountPaid: true, balanceDue: true },
    }),
    prisma.paymentReceipt.aggregate({ where: { customerId: id, deletedAt: null }, _sum: { amount: true } }),
    prisma.quotation.findMany({
      where: { customerId: id, deletedAt: null },
      orderBy: { date: 'desc' },
      take: 10,
      select: { id: true, number: true, date: true, validUntil: true, status: true, grandTotal: true },
    }),
    prisma.invoice.findMany({
      where: { customerId: id, deletedAt: null },
      orderBy: { date: 'desc' },
      take: 10,
      select: { id: true, number: true, date: true, dueDate: true, status: true, grandTotal: true, amountPaid: true, balanceDue: true },
    }),
    prisma.paymentReceipt.findMany({
      where: { customerId: id, deletedAt: null },
      orderBy: { date: 'desc' },
      take: 10,
      select: { id: true, number: true, date: true, mode: true, amount: true, transactionRef: true },
    }),
    prisma.creditNote.findMany({
      where: { customerId: id, deletedAt: null },
      orderBy: { date: 'desc' },
      take: 10,
      select: { id: true, number: true, date: true, reason: true, grandTotal: true },
    }),
    prisma.paymentTransaction.findMany({ where: { customerId: id }, orderBy: { date: 'desc' }, take: 25 }),
  ]);

  const grandTotal = invoiceAgg._sum.grandTotal ?? 0;
  const paid = invoiceAgg._sum.amountPaid ?? 0;

  return {
    ...customer,
    totals: {
      invoiced: grandTotal,
      received: receiptAgg._sum.amount ?? 0,
      outstanding: invoiceAgg._sum.balanceDue ?? 0,
    },
    recent: { quotations, invoices, receipts, creditNotes },
    ledger: transactions,
  };
}
