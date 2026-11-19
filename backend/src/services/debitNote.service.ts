import { Prisma } from '@prisma/client';
import { prisma, runTransaction } from '../config/prisma';
import { HttpError, notFound } from '../utils/http';
import { ListQuery, skipTake, paginated } from '../utils/pagination';
import { calculateGst } from './gst.service';
import { partyTaxType, resolveParties, withDocumentNumber } from './document.service';
import type { NoteItemInput } from './creditNote.service';

export interface DebitNoteInput {
  supplierId: string;
  date?: string | Date;
  reason?: string | null;
  items: NoteItemInput[];
  roundOff?: boolean;
}

export async function list(q: ListQuery & { supplierId?: string }) {
  const where: Prisma.DebitNoteWhereInput = { deletedAt: null };
  if (q.q) {
    where.OR = [
      { number: { contains: q.q } },
      { supplier: { name: { contains: q.q, mode: 'insensitive' } } },
    ];
  }
  if (q.supplierId) where.supplierId = q.supplierId;

  const [items, total] = await prisma.$transaction([
    prisma.debitNote.findMany({ where, orderBy: { createdAt: q.order }, ...skipTake(q), include: { supplier: { select: { name: true } } } }),
    prisma.debitNote.count({ where }),
  ]);
  return paginated(items, total, q);
}

export async function getById(id: string) {
  const dbn = await prisma.debitNote.findFirst({
    where: { id, deletedAt: null },
    include: { items: { orderBy: { position: 'asc' } }, supplier: true },
  });
  if (!dbn) throw notFound('Debit note');
  return dbn;
}

async function compute(input: DebitNoteInput) {
  const { company, supplier } = await resolveParties(undefined, input.supplierId);
  const settings = await prisma.appSettings.findFirst();
  const gstEnabled = settings?.gstEnabled ?? true;
  const taxType = partyTaxType(company.stateCode, supplier?.stateCode, gstEnabled);
  const gst = calculateGst({
    items: input.items.map((it) => ({ quantity: it.quantity, rate: it.rate, gstRate: it.gstRate })),
    taxType,
    pricesIncludeTax: false,
    roundOff: input.roundOff !== false,
  });
  return { company, supplier, taxType, gst };
}

function noteRows(input: DebitNoteInput, gst: ReturnType<typeof calculateGst>) {
  return input.items.map((it, i) => {
    const g = gst.items[i];
    return {
      position: i,
      name: it.name,
      hsnSac: it.hsnSac ?? null,
      unit: it.unit ?? 'NOS',
      quantity: new Prisma.Decimal(it.quantity),
      rate: new Prisma.Decimal(it.rate),
      gstRate: new Prisma.Decimal(it.gstRate),
      taxable: new Prisma.Decimal(g.taxable),
      cgst: new Prisma.Decimal(g.cgst),
      sgst: new Prisma.Decimal(g.sgst),
      igst: new Prisma.Decimal(g.igst),
      total: new Prisma.Decimal(g.total),
    };
  });
}

function snapshot(company: Record<string, unknown>, supplier: Record<string, unknown | null>) {
  return {
    supplierSnapshot: {
      name: supplier.name ?? '', gstin: supplier.gstin ?? null,
      address: supplier.address ?? null, mobile: supplier.mobile ?? null, email: supplier.email ?? null,
      state: supplier.state ?? null,
    } as unknown as Prisma.InputJsonValue,
    companySnapshot: {
      name: company.name, gstin: company.gstin, pan: company.pan, address: company.address,
      city: company.city, state: company.state, stateCode: company.stateCode, pincode: company.pincode,
      mobile: company.mobile, email: company.email, website: company.website,
      bankName: company.bankName, accountNumber: company.accountNumber,
      ifsc: company.ifsc, upiId: company.upiId, logoPath: company.logoPath, signaturePath: company.signaturePath,
      termsConditions: company.termsConditions,
    } as unknown as Prisma.InputJsonValue,
  };
}

export async function createDebitNote(input: DebitNoteInput) {
  if (!input.items.length) throw new HttpError(400, 'Add at least one item to the debit note.');
  if (input.items.some((it) => it.quantity <= 0 || it.rate < 0)) {
    throw new HttpError(400, 'Quantities must be positive and rates cannot be negative.');
  }
  const { company, supplier, taxType, gst } = await compute(input);
  const total = Number(gst.grandTotal);
  if (total <= 0) throw new HttpError(400, 'Debit note total must be greater than zero.');
  const date = input.date ? new Date(input.date) : new Date();

  return withDocumentNumber('DEBIT_NOTE', date, async (number) => {
    const dbn = await prisma.debitNote.create({
      data: {
        number,
        supplierId: input.supplierId,
        date,
        reason: input.reason ?? null,
        taxType,
        taxableTotal: new Prisma.Decimal(gst.taxableTotal),
        cgstTotal: new Prisma.Decimal(gst.cgstTotal),
        sgstTotal: new Prisma.Decimal(gst.sgstTotal),
        igstTotal: new Prisma.Decimal(gst.igstTotal),
        roundOff: new Prisma.Decimal(gst.roundOff),
        grandTotal: new Prisma.Decimal(gst.grandTotal),
        ...snapshot(company as unknown as Record<string, unknown>, supplier as unknown as Record<string, unknown>),
        items: { create: noteRows(input, gst) },
      },
      include: { items: { orderBy: { position: 'asc' } }, supplier: true },
    });

    await prisma.paymentTransaction.create({
      data: {
        type: 'DEBIT_NOTE',
        supplierId: input.supplierId,
        refType: 'DEBIT_NOTE',
        refId: dbn.id,
        refNumber: dbn.number,
        debit: new Prisma.Decimal(gst.grandTotal),
        narration: `Debit note ${dbn.number}`,
      },
    });
    return dbn;
  });
}

export async function updateDebitNote(id: string, input: DebitNoteInput) {
  const existing = await prisma.debitNote.findFirst({ where: { id, deletedAt: null } });
  if (!existing) throw notFound('Debit note');
  if (!input.items.length) throw new HttpError(400, 'Add at least one item to the debit note.');
  const { taxType, gst } = await compute(input);
  const total = Number(gst.grandTotal);
  if (total <= 0) throw new HttpError(400, 'Debit note total must be greater than zero.');

  return prisma.debitNote.update({
    where: { id },
    data: {
      supplierId: input.supplierId,
      date: input.date ? new Date(input.date) : existing.date,
      reason: input.reason ?? null,
      taxType,
      taxableTotal: new Prisma.Decimal(gst.taxableTotal),
      cgstTotal: new Prisma.Decimal(gst.cgstTotal),
      sgstTotal: new Prisma.Decimal(gst.sgstTotal),
      igstTotal: new Prisma.Decimal(gst.igstTotal),
      roundOff: new Prisma.Decimal(gst.roundOff),
      grandTotal: new Prisma.Decimal(gst.grandTotal),
      items: { deleteMany: {}, create: noteRows(input, gst) },
    },
    include: { items: { orderBy: { position: 'asc' } }, supplier: true },
  });
}

export async function remove(id: string) {
  const existing = await prisma.debitNote.findFirst({ where: { id, deletedAt: null } });
  if (!existing) throw notFound('Debit note');

  // The ledger keeps its original line; a compensating credit documents the reversal.
  await runTransaction(async (tx) => {
    await tx.debitNote.update({ where: { id }, data: { deletedAt: new Date() } });
    await tx.paymentTransaction.create({
      data: {
        type: 'DEBIT_NOTE',
        supplierId: existing.supplierId,
        refType: 'DEBIT_NOTE',
        refId: existing.id,
        refNumber: existing.number,
        credit: existing.grandTotal,
        narration: `Debit note ${existing.number} reversed`,
      },
    });
  });
  return { archived: true };
}
