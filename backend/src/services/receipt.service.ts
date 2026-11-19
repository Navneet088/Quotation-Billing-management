import { Prisma } from '@prisma/client';
import { prisma, runTransaction } from '../config/prisma';
import { HttpError, notFound } from '../utils/http';
import { ListQuery, skipTake, paginated } from '../utils/pagination';
import { resolveParties, withDocumentNumber } from './document.service';
import { recomputeInvoicePayment } from './invoice.service';

export interface ReceiptAllocationInput {
  invoiceId: string;
  amount: number;
}

export interface ReceiptInput {
  customerId: string;
  date?: string | Date;
  mode: 'CASH' | 'UPI' | 'BANK_TRANSFER' | 'CHEQUE' | 'CARD' | 'OTHER';
  amount: number;
  transactionRef?: string | null;
  remarks?: string | null;
  allocations?: ReceiptAllocationInput[];
}

export async function list(q: ListQuery & { customerId?: string }) {
  const where: Prisma.PaymentReceiptWhereInput = { deletedAt: null };
  if (q.q) {
    where.OR = [
      { number: { contains: q.q } },
      { transactionRef: { contains: q.q } },
      { customer: { name: { contains: q.q, mode: 'insensitive' } } },
    ];
  }
  if (q.customerId) where.customerId = q.customerId;

  const [items, total] = await prisma.$transaction([
    prisma.paymentReceipt.findMany({
      where,
      orderBy: { date: q.order },
      ...skipTake(q),
      include: {
        customer: { select: { name: true } },
        _count: { select: { allocations: true } },
      },
    }),
    prisma.paymentReceipt.count({ where }),
  ]);
  return paginated(items, total, q);
}

export async function getById(id: string) {
  const receipt = await prisma.paymentReceipt.findFirst({
    where: { id, deletedAt: null },
    include: {
      customer: true,
      allocations: { include: { invoice: { select: { id: true, number: true, grandTotal: true, status: true } } } },
    },
  });
  if (!receipt) throw notFound('Payment receipt');
  return receipt;
}

/**
 * Records a payment: RC number, allocations against open invoices (never more
 * than each invoice's balance), leftover kept as unallocated advance, invoice
 * status recompute and the customer ledger credit — all in one transaction.
 */
export async function createReceipt(input: ReceiptInput) {
  if (input.amount <= 0) throw new HttpError(400, 'Receipt amount must be greater than 0');

  const allocationTotal = (input.allocations ?? []).reduce((s, a) => s + a.amount, 0);
  if (allocationTotal > input.amount + 0.001) {
    throw new HttpError(400, 'Allocated amount cannot exceed the receipt total.');
  }

  const { customer } = await resolveParties(input.customerId);
  const date = input.date ? new Date(input.date) : new Date();

  return withDocumentNumber('RECEIPT', date, async (number) => {
    return runTransaction(async (tx) => {
      // Validate every allocation against the live invoice balance.
      for (const alloc of input.allocations ?? []) {
        const invoice = await tx.invoice.findFirst({ where: { id: alloc.invoiceId, deletedAt: null } });
        if (!invoice) throw new HttpError(400, 'One of the invoices no longer exists.');
        if (invoice.customerId !== input.customerId) {
          throw new HttpError(400, `Invoice ${invoice.number} belongs to a different customer.`);
        }
        if (invoice.status === 'CANCELLED' || invoice.status === 'DRAFT') {
          throw new HttpError(400, `Invoice ${invoice.number} is ${invoice.status.toLowerCase()} and cannot receive payments.`);
        }
        if (alloc.amount <= 0) throw new HttpError(400, 'Allocation amounts must be greater than 0.');
        if (alloc.amount > Number(invoice.balanceDue) + 0.001) {
          throw new HttpError(400, `Allocation exceeds the balance due on ${invoice.number} (₹${Number(invoice.balanceDue).toFixed(2)}).`);
        }
      }

      const receipt = await tx.paymentReceipt.create({
        data: {
          number,
          customerId: input.customerId,
          date,
          mode: input.mode,
          amount: new Prisma.Decimal(input.amount),
          unallocated: new Prisma.Decimal((input.amount - allocationTotal).toFixed(2)),
          transactionRef: input.transactionRef ?? null,
          remarks: input.remarks ?? null,
          customerSnapshot: {
            name: customer?.name ?? '', gstin: customer?.gstin ?? null,
            address: customer?.billingAddress ?? null, mobile: customer?.mobile ?? null,
            email: customer?.email ?? null, state: customer?.state ?? null,
          },
          companySnapshot: (await tx.companyProfile.findFirst()) as unknown as Prisma.InputJsonValue,
          allocations: {
            create: (input.allocations ?? []).map((a) => ({
              invoiceId: a.invoiceId,
              amount: new Prisma.Decimal(a.amount.toFixed(2)),
            })),
          },
        },
        include: { allocations: true },
      });

      for (const alloc of receipt.allocations) {
        await recomputeInvoicePayment(alloc.invoiceId, tx);
      }

      await tx.paymentTransaction.create({
        data: {
          type: 'PAYMENT_RECEIVED',
          customerId: input.customerId,
          receiptId: receipt.id,
          refType: 'RECEIPT',
          refId: receipt.id,
          refNumber: receipt.number,
          date,
          credit: new Prisma.Decimal(input.amount),
          narration: `Payment ${receipt.number} via ${input.mode.toLowerCase()}${input.transactionRef ? ` (ref ${input.transactionRef})` : ''}`,
        },
      });

      return tx.paymentReceipt.findUnique({
        where: { id: receipt.id },
        include: {
          customer: true,
          allocations: { include: { invoice: { select: { id: true, number: true, grandTotal: true, status: true } } } },
        },
      });
    });
  });
}

/** Cancels a receipt and reverses every allocation + ledger entry atomically. */
export async function cancelReceipt(id: string) {
  const receipt = await prisma.paymentReceipt.findFirst({
    where: { id, deletedAt: null },
    include: { allocations: true },
  });
  if (!receipt) throw notFound('Payment receipt');
  if (receipt.cancelledAt) throw new HttpError(409, `Receipt ${receipt.number} is already cancelled.`);

  return runTransaction(async (tx) => {
    await tx.paymentReceipt.update({ where: { id }, data: { cancelledAt: new Date(), unallocated: new Prisma.Decimal(0) } });
    await tx.paymentAllocation.deleteMany({ where: { receiptId: id } });

    // Reverse the ledger credit with a compensating debit entry.
    await tx.paymentTransaction.create({
      data: {
        type: 'PAYMENT_RECEIVED',
        customerId: receipt.customerId,
        receiptId: receipt.id,
        refType: 'RECEIPT',
        refId: receipt.id,
        refNumber: receipt.number,
        debit: receipt.amount,
        narration: `Cancellation of receipt ${receipt.number}`,
      },
    });

    // Recompute each affected invoice from its (now empty) allocation set.
    const invoiceIds = new Set(receipt.allocations.map((a) => a.invoiceId));
    for (const invoiceId of invoiceIds) {
      await recomputeInvoicePayment(invoiceId, tx);
    }
    return tx.paymentReceipt.findUnique({ where: { id } });
  });
}

export async function removeReceipt(id: string) {
  const existing = await prisma.paymentReceipt.findFirst({ where: { id, deletedAt: null } });
  if (!existing) throw notFound('Payment receipt');
  if (!existing.cancelledAt) {
    throw new HttpError(409, 'Cancel the receipt before deleting it so its allocations are reversed first.');
  }
  await prisma.paymentReceipt.update({ where: { id }, data: { deletedAt: new Date() } });
  return { archived: true };
}
