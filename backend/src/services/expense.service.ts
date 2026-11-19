import { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import { notFound } from '../utils/http';
import { ListQuery, skipTake, paginated } from '../utils/pagination';
import { deleteUpload } from './storage.service';

export interface ExpenseInput {
  date?: string | Date;
  category: string;
  description?: string | null;
  amount: number;
  gstAmount?: number;
  mode?: 'CASH' | 'UPI' | 'BANK_TRANSFER' | 'CHEQUE' | 'CARD' | 'OTHER';
  supplierId?: string | null;
  reference?: string | null;
}

export async function list(q: ListQuery & { category?: string; supplierId?: string }) {
  const where: Prisma.ExpenseWhereInput = { deletedAt: null };
  if (q.q) {
    where.OR = [
      { category: { contains: q.q, mode: 'insensitive' } },
      { description: { contains: q.q, mode: 'insensitive' } },
      { reference: { contains: q.q, mode: 'insensitive' } },
    ];
  }
  if (q.category) where.category = q.category;
  if (q.supplierId) where.supplierId = q.supplierId;

  const [items, total] = await prisma.$transaction([
    prisma.expense.findMany({ where, orderBy: { date: q.order }, ...skipTake(q), include: { supplier: { select: { name: true } } } }),
    prisma.expense.count({ where }),
  ]);
  return paginated(items, total, q);
}

export async function getById(id: string) {
  const expense = await prisma.expense.findFirst({ where: { id, deletedAt: null }, include: { supplier: true } });
  if (!expense) throw notFound('Expense');
  return expense;
}

async function deleteAttachment(relPath: string | null | undefined) {
  if (!relPath) return;
  await deleteUpload(relPath);
}

export async function createExpense(input: ExpenseInput, attachmentPath?: string | null) {
  return prisma.expense.create({
    data: {
      date: input.date ? new Date(input.date) : new Date(),
      category: input.category,
      description: input.description ?? null,
      amount: new Prisma.Decimal(input.amount),
      gstAmount: new Prisma.Decimal(input.gstAmount ?? 0),
      mode: input.mode ?? 'CASH',
      supplierId: input.supplierId ?? null,
      reference: input.reference ?? null,
      attachmentPath: attachmentPath ?? null,
    },
    include: { supplier: true },
  });
}

export async function updateExpense(id: string, input: ExpenseInput, attachmentPath?: string | null) {
  const existing = await prisma.expense.findFirst({ where: { id, deletedAt: null } });
  if (!existing) throw notFound('Expense');

  const newPath = attachmentPath ?? null;
  if (newPath && existing.attachmentPath && existing.attachmentPath !== newPath) {
    await deleteAttachment(existing.attachmentPath); // replaced upload — remove the old file
  }

  return prisma.expense.update({
    where: { id },
    data: {
      date: input.date ? new Date(input.date) : existing.date,
      category: input.category,
      description: input.description ?? null,
      amount: new Prisma.Decimal(input.amount),
      gstAmount: new Prisma.Decimal(input.gstAmount ?? 0),
      mode: input.mode ?? 'CASH',
      supplierId: input.supplierId ?? null,
      reference: input.reference ?? null,
      ...(newPath ? { attachmentPath: newPath } : {}),
    },
    include: { supplier: true },
  });
}

export async function remove(id: string) {
  const existing = await prisma.expense.findFirst({ where: { id, deletedAt: null } });
  if (!existing) throw notFound('Expense');
  await prisma.expense.delete({ where: { id } });
  await deleteAttachment(existing.attachmentPath);
  return { deleted: true };
}
