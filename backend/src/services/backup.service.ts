import { Prisma } from '@prisma/client';
import { prisma, runTransaction } from '../config/prisma';
import { badRequest } from '../utils/http';

/**
 * Backup format: a single JSON document with a table map. Dates serialize as
 * ISO strings and decimals as strings; Prisma accepts both back on restore.
 * AuditLog / BackupHistory are backed up for completeness but never restored —
 * the local audit trail must survive a restore.
 */
const BACKUP_TABLES = [
  'companyProfile',
  'appSettings',
  'productCategory',
  'customer',
  'supplier',
  'product',
  'quotation',
  'quotationItem',
  'proformaInvoice',
  'proformaInvoiceItem',
  'purchaseOrder',
  'purchaseOrderItem',
  'invoice',
  'invoiceItem',
  'deliveryNote',
  'deliveryNoteItem',
  'paymentReceipt',
  'paymentAllocation',
  'paymentTransaction',
  'creditNote',
  'creditNoteItem',
  'debitNote',
  'debitNoteItem',
  'expense',
  'notification',
  'documentAttachment',
  'documentSequence',
] as const;

type BackupTable = (typeof BACKUP_TABLES)[number];

const RESTORE_ORDER = BACKUP_TABLES;
const DELETE_ORDER = [...BACKUP_TABLES].reverse();

export async function exportBackup() {
  const data: Record<string, unknown[]> = {};
  for (const table of BACKUP_TABLES) {
    data[table] = await (prisma[table] as unknown as { findMany: () => Promise<unknown[]> }).findMany();
  }
  return {
    format: 'quotewill-bill-backup',
    version: 1,
    createdAt: new Date().toISOString(),
    counts: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v.length])),
    data,
  };
}

export interface RestorePayload {
  format?: string;
  version?: number;
  data: Record<string, unknown[]>;
}

export async function restoreBackup(payload: RestorePayload) {
  const data = payload?.data;
  if (!data || typeof data !== 'object') throw badRequest('Backup file is missing the "data" section');
  if (payload.format && payload.format !== 'quotewill-bill-backup') throw badRequest('Unrecognized backup format');

  const rows: Partial<Record<BackupTable, unknown[]>> = {};
  for (const table of RESTORE_ORDER) {
    const value = data[table];
    if (value === undefined) continue;
    if (!Array.isArray(value)) throw badRequest(`Backup section "${table}" must be an array`);
    rows[table] = value;
  }
  if (rows.appSettings && (rows.appSettings as unknown[]).length > 1) {
    throw badRequest('Backup contains more than one settings row');
  }

  await runTransaction(async (tx) => {
    for (const table of DELETE_ORDER) {
      await (tx[table] as unknown as { deleteMany: () => Promise<unknown> }).deleteMany();
    }
    for (const table of RESTORE_ORDER) {
      const tableRows = rows[table];
      if (!tableRows || tableRows.length === 0) continue;
      await (tx[table] as unknown as { createMany: (args: { data: unknown[]; skipDuplicates?: boolean }) => Promise<unknown> })
        .createMany({ data: tableRows, skipDuplicates: true });
    }
  });

  return {
    counts: Object.fromEntries(Object.entries(rows).map(([k, v]) => [k, (v as unknown[]).length])),
  };
}

export async function listBackupHistory() {
  return prisma.backupHistory.findMany({ orderBy: { createdAt: 'desc' }, take: 20 });
}

export async function recordBackupHistory(fileName: string, sizeBytes: number, kind: string, status: string, error?: string) {
  return prisma.backupHistory.create({ data: { fileName, sizeBytes, kind, status, error } });
}
