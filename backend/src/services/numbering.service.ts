import { DocType, Prisma } from '@prisma/client';
import { currentBusinessId } from '../config/tenant';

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

export function formatNumber(prefix: string, n: number, padding: number, period?: string, separator: '/' | '-' = '/') {
  const value = String(n).padStart(padding, '0');
  if (!period || period === 'ALL') return `${prefix}-${value}`;
  return `${prefix}${separator}${period}${separator}${value}`;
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
  const businessId = currentBusinessId();
  const settings = await tx.appSettings.findFirst();
  const customPrefixes = (settings?.prefixes ?? {}) as Partial<Record<DocType, string>>;
  const business = await tx.business.findUnique({
    where: { id: businessId },
    select: { quotationPrefix: true, quotationNumberFormat: true, quotationNumberPadding: true },
  });
  const defaultPrefix = docType === 'QUOTATION' && business?.quotationPrefix
    ? business.quotationPrefix
    : DEFAULT_PREFIX[docType];
  const prefix = customPrefixes[docType] || defaultPrefix;

  // Quotations follow the business-level SRD format (default QT-2026-0001).
  // Other document types keep the legacy financial-year/plain behaviour.
  let period: string | undefined;
  let padding: number;
  let separator: '/' | '-' = '/';
  if (docType === 'QUOTATION') {
    const format = business?.quotationNumberFormat ?? 'YEAR';
    padding = Math.min(10, Math.max(1, business?.quotationNumberPadding ?? 4));
    if (format === 'FY') {
      period = financialYearLabel(date, settings?.fyStartMonth ?? 4);
      separator = '/';
    } else if (format === 'YEAR') {
      period = String(date.getFullYear());
      separator = '-';
    } else {
      period = undefined;
    }
  } else {
    const useFy = settings?.useFinancialYear ?? false;
    padding = 5;
    period = useFy ? financialYearLabel(date, settings?.fyStartMonth ?? 4) : undefined;
  }

  const sequenceKey = period ?? 'ALL';
  const seq = await tx.documentSequence.upsert({
    where: { businessId_docType_financialYear: { businessId, docType, financialYear: sequenceKey } },
    create: { businessId, docType, financialYear: sequenceKey, prefix, lastNumber: 1, padding },
    update: { lastNumber: { increment: 1 }, prefix, padding },
  });

  return formatNumber(seq.prefix, seq.lastNumber, seq.padding, period, separator);
}
