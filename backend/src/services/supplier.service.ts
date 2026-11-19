import { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import { ListQuery, skipTake } from '../utils/pagination';

export function buildWhere(q: ListQuery): Prisma.SupplierWhereInput {
  const where: Prisma.SupplierWhereInput = { deletedAt: null };
  if (q.q) {
    where.OR = [
      { name: { contains: q.q, mode: 'insensitive' } },
      { contactPerson: { contains: q.q, mode: 'insensitive' } },
      { mobile: { contains: q.q } },
      { email: { contains: q.q } },
      { gstin: { contains: q.q } },
    ];
  }
  return where;
}

export async function list(q: ListQuery) {
  const where = buildWhere(q);
  const orderBy: Prisma.SupplierOrderByWithRelationInput =
    q.sort === 'name' ? { name: q.order } : { createdAt: q.order };

  const poRows = await prisma.purchaseOrder.groupBy({
    by: ['supplierId'],
    where: { deletedAt: null, status: { not: 'CANCELLED' } },
    _count: { _all: true },
    _sum: { grandTotal: true },
    orderBy: { supplierId: 'asc' },
  });

  const [items, total] = await prisma.$transaction([
    prisma.supplier.findMany({ where, orderBy, ...skipTake(q) }),
    prisma.supplier.count({ where }),
  ]);

  const poMap = new Map(poRows.map((p) => [p.supplierId, p]));
  return items.map((s) => ({
    ...s,
    purchaseOrderCount: poMap.get(s.id)?._count?._all ?? 0,
    purchaseTotal: Number(poMap.get(s.id)?._sum?.grandTotal ?? 0),
  }));
}

export async function getById(id: string) {
  const supplier = await prisma.supplier.findFirst({ where: { id, deletedAt: null } });
  if (!supplier) return null;

  const [poAgg, debitAgg, purchaseOrders, debitNotes, expenses, transactions] = await prisma.$transaction([
    prisma.purchaseOrder.aggregate({
      where: { supplierId: id, deletedAt: null, status: { not: 'CANCELLED' } },
      _sum: { grandTotal: true, amountPaid: true },
      _count: { _all: true },
    }),
    prisma.debitNote.aggregate({ where: { supplierId: id, deletedAt: null }, _sum: { grandTotal: true } }),
    prisma.purchaseOrder.findMany({
      where: { supplierId: id, deletedAt: null },
      orderBy: { date: 'desc' },
      take: 10,
      select: { id: true, number: true, date: true, expectedDelivery: true, status: true, grandTotal: true, amountPaid: true },
    }),
    prisma.debitNote.findMany({
      where: { supplierId: id, deletedAt: null },
      orderBy: { date: 'desc' },
      take: 10,
      select: { id: true, number: true, date: true, reason: true, grandTotal: true },
    }),
    prisma.expense.findMany({
      where: { supplierId: id, deletedAt: null },
      orderBy: { date: 'desc' },
      take: 10,
      select: { id: true, date: true, category: true, amount: true, reference: true },
    }),
    prisma.paymentTransaction.findMany({ where: { supplierId: id }, orderBy: { date: 'desc' }, take: 25 }),
  ]);

  const purchaseTotal = Number(poAgg._sum.grandTotal ?? 0);
  const paidTotal = Number(poAgg._sum.amountPaid ?? 0);

  return {
    ...supplier,
    totals: {
      purchaseTotal,
      paidTotal,
      payable: purchaseTotal - paidTotal,
      debitNotes: debitAgg._sum.grandTotal ?? 0,
      purchaseOrderCount: poAgg._count._all,
    },
    recent: { purchaseOrders, debitNotes, expenses },
    ledger: transactions,
  };
}
