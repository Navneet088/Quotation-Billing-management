import { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import { HttpError, notFound } from '../utils/http';
import { ListQuery, skipTake, paginated } from '../utils/pagination';
import { resolveParties, withDocumentNumber } from './document.service';

export interface DeliveryNoteItemInput {
  productId?: string | null;
  name: string;
  hsnSac?: string | null;
  unit?: string;
  quantity: number;
}

export interface DeliveryNoteInput {
  customerId?: string;
  invoiceId?: string | null;
  date?: string | Date;
  transportDetails?: string | null;
  vehicleNumber?: string | null;
  receiverName?: string | null;
  remarks?: string | null;
  items: DeliveryNoteItemInput[];
}

export async function list(q: ListQuery & { customerId?: string; invoiceId?: string }) {
  const where: Prisma.DeliveryNoteWhereInput = { deletedAt: null };
  if (q.q) {
    where.OR = [
      { number: { contains: q.q } },
      { customer: { name: { contains: q.q, mode: 'insensitive' } } },
    ];
  }
  if (q.customerId) where.customerId = q.customerId;
  if (q.invoiceId) where.invoiceId = q.invoiceId;

  const [items, total] = await prisma.$transaction([
    prisma.deliveryNote.findMany({ where, orderBy: { date: q.order }, ...skipTake(q), include: { customer: { select: { name: true } }, invoice: { select: { number: true } } } }),
    prisma.deliveryNote.count({ where }),
  ]);
  return paginated(items, total, q);
}

export async function getById(id: string) {
  const dn = await prisma.deliveryNote.findFirst({
    where: { id, deletedAt: null },
    include: { items: { orderBy: { position: 'asc' } }, customer: true, invoice: { select: { id: true, number: true } } },
  });
  if (!dn) throw notFound('Delivery note');
  return dn;
}

/** Creates a DN, optionally cloned from an invoice's line items. */
export async function createDeliveryNote(input: DeliveryNoteInput, options?: { fromInvoiceId?: string }) {
  if (!input.items.length) throw new HttpError(400, 'Add at least one item to the delivery note.');

  let invoice: { id: string; customerId: string; customerSnapshot: unknown; transportDetails: string | null; vehicleNumber: string | null } | null = null;
  if (options?.fromInvoiceId) {
    invoice = await prisma.invoice.findFirst({ where: { id: options.fromInvoiceId, deletedAt: null } });
    if (!invoice) throw new HttpError(400, 'Source invoice not found');
    if (input.customerId && input.customerId !== invoice.customerId) {
      throw new HttpError(400, 'The selected customer does not match the source invoice.');
    }
    input.customerId = invoice.customerId;
  }
  if (!input.customerId) {
    throw new HttpError(400, 'Select a customer or a source invoice.');
  }
  const customerId: string = input.customerId;

  const { company, customer } = await resolveParties(input.customerId);
  const date = input.date ? new Date(input.date) : new Date();

  return withDocumentNumber('DELIVERY_NOTE', date, async (number) => {
    return prisma.deliveryNote.create({
      data: {
        number,
        customerId,
        invoiceId: invoice?.id ?? input.invoiceId ?? null,
        date,
        transportDetails: input.transportDetails ?? invoice?.transportDetails ?? null,
        vehicleNumber: input.vehicleNumber ?? invoice?.vehicleNumber ?? null,
        receiverName: input.receiverName ?? null,
        remarks: input.remarks ?? null,
        customerSnapshot: invoice
          ? invoice.customerSnapshot as Prisma.InputJsonValue
          : {
              name: customer?.name ?? '', gstin: customer?.gstin ?? null,
              address: customer?.billingAddress ?? null, mobile: customer?.mobile ?? null, email: customer?.email ?? null,
              state: customer?.state ?? null, city: customer?.city ?? null, pincode: customer?.pincode ?? null,
            } as unknown as Prisma.InputJsonValue,
        companySnapshot: company as unknown as Prisma.InputJsonValue,
        items: {
          create: input.items.map((it, i) => ({
            productId: it.productId ?? null,
            position: i,
            name: it.name,
            hsnSac: it.hsnSac ?? null,
            unit: it.unit ?? 'NOS',
            quantity: new Prisma.Decimal(it.quantity),
          })),
        },
      },
      include: { items: { orderBy: { position: 'asc' } }, customer: true, invoice: { select: { id: true, number: true } } },
    });
  });
}

export async function updateDeliveryNote(id: string, input: DeliveryNoteInput) {
  const existing = await prisma.deliveryNote.findFirst({ where: { id, deletedAt: null } });
  if (!existing) throw notFound('Delivery note');
  if (!input.items.length) throw new HttpError(400, 'Add at least one item to the delivery note.');

  return prisma.deliveryNote.update({
    where: { id },
    data: {
      customerId: input.customerId,
      invoiceId: input.invoiceId ?? null,
      date: input.date ? new Date(input.date) : existing.date,
      transportDetails: input.transportDetails ?? null,
      vehicleNumber: input.vehicleNumber ?? null,
      receiverName: input.receiverName ?? null,
      remarks: input.remarks ?? null,
      items: {
        deleteMany: {},
        create: input.items.map((it, i) => ({
          productId: it.productId ?? null,
          position: i,
          name: it.name,
          hsnSac: it.hsnSac ?? null,
          unit: it.unit ?? 'NOS',
          quantity: new Prisma.Decimal(it.quantity),
        })),
      },
    },
    include: { items: { orderBy: { position: 'asc' } }, customer: true, invoice: { select: { id: true, number: true } } },
  });
}

export async function remove(id: string) {
  const existing = await prisma.deliveryNote.findFirst({ where: { id, deletedAt: null } });
  if (!existing) throw notFound('Delivery note');
  await prisma.deliveryNote.delete({ where: { id } });
  return { deleted: true };
}
