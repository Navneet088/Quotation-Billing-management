import { DocType, Prisma } from '@prisma/client';

type Tx = Prisma.TransactionClient;

export const DEFAULT_PREFIX: Record<DocType, string> = {
  QUOTATION: 'QT',
  INVOICE: 'INV',
  PROFORMA: 'PI',
  PURCHASE_ORDER: 'PO',
  DELIVERY_NOTE: 'DN',
  RECEIPT: 'RC',
  CREDIT_NOTE: 'CN',
  DEBIT_NOTE: 'DBN',
};

/** Indian financial year label (Apr–Mar) e.g. 2026-27. */
export function financialYearLabel(date: Date, startMonth = 4): string {
  const m = date.getMonth() + 1;
  const startYear = m >= startMonth ? date.getFullYear() : date.getFullYear() - 1;
  return `${startYear}-${String((startYear + 1) % 100).padStart(2, '0')}`;
}

export function formatNumber(prefix: string, n: number, padding: number, fy?: string) {
  const num = String(n).padStart(padding, '0');
  return fy ? `${prefix}/${fy}/${num}` : `${prefix}-${num}`;
}

/**
 * Allocates the next document number inside the caller's transaction.
 * The upsert + atomic increment takes a row lock, so concurrent requests
 * serialize and can never receive the same number. Numbers are never
 * handed back: if the surrounding transaction rolls back, the increment
 * rolls back with it, so no gap and no reuse; once committed, a number is
 * permanently consumed even if the document is later cancelled or deleted.
 */
export async function nextDocumentNumber(tx: Tx, docType: DocType, date = new Date()): Promise<string> {
  const settings = await tx.appSettings.findFirst();
  const useFy = settings?.useFinancialYear ?? false;
  const customPrefixes = (settings?.prefixes ?? {}) as Partial<Record<DocType, string>>;
  const prefix = customPrefixes[docType] || DEFAULT_PREFIX[docType];
  const fy = useFy ? financialYearLabel(date, settings?.fyStartMonth ?? 4) : 'ALL';

  const seq = await tx.documentSequence.upsert({
    where: { docType_financialYear: { docType, financialYear: fy } },
    create: { docType, financialYear: fy, prefix, lastNumber: 1 },
    update: { lastNumber: { increment: 1 }, prefix },
  });

  return formatNumber(seq.prefix, seq.lastNumber, seq.padding, useFy ? fy : undefined);
}
