import { Prisma, QuotationStatus } from '@prisma/client';
import { prisma } from '../config/prisma';
import { currentBusinessId } from '../config/tenant';
import { resolveRange, type ReportRange } from './report.service';

/**
 * Quotation-centric reporting for V1 (invoices are out of scope). The numbers
 * mirror the quotation list: drafts are excluded from money totals and
 * rejected/expired quotations never count as sales.
 */
const COUNTED_STATUSES: QuotationStatus[] = ['SENT', 'ACCEPTED', 'CONVERTED', 'EXPIRED'];
const WON_STATUSES: QuotationStatus[] = ['ACCEPTED', 'CONVERTED'];

function money(value: Prisma.Decimal | number | null | undefined): number {
  return Number(value ?? 0);
}

function monthLabelKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function monthKeys(range: ReportRange): string[] {
  const keys: string[] = [];
  const cursor = new Date(range.from.getFullYear(), range.from.getMonth(), 1);
  const endKey = monthLabelKey(range.to);
  for (;;) {
    const key = monthLabelKey(cursor);
    keys.push(key);
    if (key === endKey) break;
    cursor.setMonth(cursor.getMonth() + 1);
  }
  return keys;
}

interface MonthRow {
  month: string;
  total: string;
  count: number;
}

function series(range: ReportRange, rows: MonthRow[]): { month: string; total: number; count: number }[] {
  const map = new Map(rows.map((r) => [r.month, r]));
  return monthKeys(range).map((month) => ({
    month,
    total: Number(map.get(month)?.total ?? 0),
    count: Number(map.get(month)?.count ?? 0),
  }));
}

export async function getQuotationSalesReport(from?: Date | string, to?: Date | string) {
  const range = resolveRange(from, to);
  const businessId = currentBusinessId();
  const dateWhere = { businessId, deletedAt: null, date: { gte: range.from, lte: range.to } };
  const countedWhere = { ...dateWhere, status: { in: COUNTED_STATUSES } };
  const wonWhere = { ...dateWhere, status: { in: WON_STATUSES } };

  const [countedAgg, wonAgg, allCount, statusRows, monthlyRows, wonMonthlyRows, topCustomers, topProducts, recent] =
    await Promise.all([
      prisma.quotation.aggregate({
        where: countedWhere,
        _sum: { grandTotal: true, taxableTotal: true },
        _count: { _all: true },
      }),
      prisma.quotation.aggregate({
        where: wonWhere,
        _sum: { grandTotal: true },
        _count: { _all: true },
      }),
      prisma.quotation.count({ where: dateWhere }),
      prisma.quotation.groupBy({
        by: ['status'],
        where: dateWhere,
        _count: { _all: true },
        _sum: { grandTotal: true },
      }),
      prisma.$queryRaw<MonthRow[]>`
        SELECT to_char(date_trunc('month', "date"), 'YYYY-MM') AS month,
               SUM("grandTotal")::text AS total,
               COUNT(*)::int AS count
        FROM "Quotation"
        WHERE "businessId" = ${businessId} AND "deletedAt" IS NULL
          AND status IN ('SENT','ACCEPTED','CONVERTED','EXPIRED')
          AND "date" >= ${range.from} AND "date" <= ${range.to}
        GROUP BY 1 ORDER BY 1`,
      prisma.$queryRaw<MonthRow[]>`
        SELECT to_char(date_trunc('month', "date"), 'YYYY-MM') AS month,
               SUM("grandTotal")::text AS total,
               COUNT(*)::int AS count
        FROM "Quotation"
        WHERE "businessId" = ${businessId} AND "deletedAt" IS NULL
          AND status IN ('ACCEPTED','CONVERTED')
          AND "date" >= ${range.from} AND "date" <= ${range.to}
        GROUP BY 1 ORDER BY 1`,
      prisma.$queryRaw<{ customerId: string; name: string; quotationCount: number; total: string; wonTotal: string }[]>`
        SELECT q."customerId" AS "customerId",
               c.name AS name,
               COUNT(*)::int AS "quotationCount",
               SUM(q."grandTotal")::text AS total,
               SUM(CASE WHEN q.status IN ('ACCEPTED','CONVERTED') THEN q."grandTotal" ELSE 0 END)::text AS "wonTotal"
        FROM "Quotation" q
        JOIN "Customer" c ON c.id = q."customerId"
        WHERE q."businessId" = ${businessId} AND q."deletedAt" IS NULL
          AND q.status IN ('SENT','ACCEPTED','CONVERTED','EXPIRED')
          AND q."date" >= ${range.from} AND q."date" <= ${range.to}
        GROUP BY q."customerId", c.name
        ORDER BY SUM(q."grandTotal") DESC
        LIMIT 10`,
      prisma.$queryRaw<{ name: string; quantity: string; amount: string; count: number }[]>`
        SELECT it.name AS name,
               SUM(it.quantity)::text AS quantity,
               SUM(it.total)::text AS amount,
               COUNT(*)::int AS count
        FROM "QuotationItem" it
        JOIN "Quotation" q ON q.id = it."quotationId"
        WHERE q."businessId" = ${businessId} AND q."deletedAt" IS NULL
          AND q.status IN ('SENT','ACCEPTED','CONVERTED','EXPIRED')
          AND q."date" >= ${range.from} AND q."date" <= ${range.to}
          AND (it."isOptional" = false OR it."includeInTotal" = true)
        GROUP BY it.name
        ORDER BY SUM(it.total) DESC
        LIMIT 10`,
      prisma.quotation.findMany({
        where: dateWhere,
        select: {
          id: true,
          number: true,
          date: true,
          validUntil: true,
          status: true,
          grandTotal: true,
          customer: { select: { name: true } },
        },
        orderBy: { date: 'desc' },
        take: 12,
      }),
    ]);

  const quotedTotal = money(countedAgg._sum.grandTotal);
  const quotationCount = countedAgg._count._all;
  const wonTotal = money(wonAgg._sum.grandTotal);
  const wonCount = wonAgg._count._all;
  const acceptedOrConverted = wonCount;
  const statusCount = (status: QuotationStatus) => statusRows.find((s) => s.status === status)?._count._all ?? 0;

  const statusMap = new Map(series(range, monthlyRows).map((p) => [p.month, p]));
  const wonMap = new Map(series(range, wonMonthlyRows).map((p) => [p.month, p]));

  return {
    range: { from: range.from, to: range.to },
    kpis: {
      quotedTotal,
      quotationCount,
      averageValue: quotationCount > 0 ? quotedTotal / quotationCount : 0,
      wonTotal,
      wonCount,
      conversionRate: quotationCount > 0 ? Number(((acceptedOrConverted / quotationCount) * 100).toFixed(1)) : 0,
      valueConversionRate: quotedTotal > 0 ? Number(((wonTotal / quotedTotal) * 100).toFixed(1)) : 0,
      draftCount: statusCount('DRAFT'),
      sentCount: statusCount('SENT'),
      acceptedCount: statusCount('ACCEPTED'),
      convertedCount: statusCount('CONVERTED'),
      rejectedCount: statusCount('REJECTED'),
      expiredCount: statusCount('EXPIRED'),
      totalCount: allCount,
      taxableTotal: money(countedAgg._sum.taxableTotal),
    },
    charts: {
      monthly: series(range, monthlyRows).map((p) => ({
        month: p.month,
        quoted: p.total,
        won: wonMap.get(p.month)?.total ?? 0,
        count: p.count,
      })),
      status: statusRows
        .map((s) => ({ status: s.status, count: s._count._all, total: money(s._sum.grandTotal) }))
        .sort((a, b) => b.count - a.count),
    },
    topCustomers: topCustomers.map((c) => ({
      customerId: c.customerId,
      name: c.name,
      quotationCount: c.quotationCount,
      total: Number(c.total),
      wonTotal: Number(c.wonTotal),
    })),
    topProducts: topProducts.map((p) => ({
      name: p.name,
      quantity: Number(p.quantity),
      amount: Number(p.amount),
      count: p.count,
    })),
    recentQuotations: recent.map((q) => ({
      id: q.id,
      number: q.number,
      customerName: q.customer?.name ?? '—',
      date: q.date,
      validUntil: q.validUntil,
      status: q.status,
      grandTotal: money(q.grandTotal),
    })),
  };
}

export async function getQuotationGstReport(from?: Date | string, to?: Date | string) {
  const range = resolveRange(from, to);
  const businessId = currentBusinessId();
  const countedWhere = {
    businessId,
    deletedAt: null,
    status: { in: COUNTED_STATUSES },
    date: { gte: range.from, lte: range.to },
  };

  const [summaryAgg, byMonthRows, byRateRows, byHsnRows] = await Promise.all([
    prisma.quotation.aggregate({
      where: countedWhere,
      _sum: {
        taxableTotal: true,
        cgstTotal: true,
        sgstTotal: true,
        igstTotal: true,
        grandTotal: true,
        chargesTaxTotal: true,
      },
      _count: { _all: true },
    }),
    prisma.$queryRaw<{ month: string; taxable: string; cgst: string; sgst: string; igst: string; total: string }[]>`
      SELECT to_char(date_trunc('month', "date"), 'YYYY-MM') AS month,
             SUM("taxableTotal")::text AS taxable,
             SUM("cgstTotal")::text AS cgst,
             SUM("sgstTotal")::text AS sgst,
             SUM("igstTotal")::text AS igst,
             SUM("grandTotal")::text AS total
      FROM "Quotation"
      WHERE "businessId" = ${businessId} AND "deletedAt" IS NULL
        AND status IN ('SENT','ACCEPTED','CONVERTED','EXPIRED')
        AND "date" >= ${range.from} AND "date" <= ${range.to}
      GROUP BY 1 ORDER BY 1`,
    prisma.$queryRaw<{ gstRate: string; taxable: string; cgst: string; sgst: string; igst: string; lineCount: number }[]>`
      SELECT it."gstRate"::text AS "gstRate",
             SUM(it.taxable)::text AS taxable,
             SUM(it.cgst)::text AS cgst,
             SUM(it.sgst)::text AS sgst,
             SUM(it.igst)::text AS igst,
             COUNT(*)::int AS "lineCount"
      FROM "QuotationItem" it
      JOIN "Quotation" q ON q.id = it."quotationId"
      WHERE q."businessId" = ${businessId} AND q."deletedAt" IS NULL
        AND q.status IN ('SENT','ACCEPTED','CONVERTED','EXPIRED')
        AND q."date" >= ${range.from} AND q."date" <= ${range.to}
        AND (it."isOptional" = false OR it."includeInTotal" = true)
      GROUP BY it."gstRate"
      ORDER BY it."gstRate" DESC`,
    prisma.$queryRaw<{ hsnSac: string; taxable: string; cgst: string; sgst: string; igst: string; lineCount: number }[]>`
      SELECT COALESCE(NULLIF(it."hsnSac", ''), '—') AS "hsnSac",
             SUM(it.taxable)::text AS taxable,
             SUM(it.cgst)::text AS cgst,
             SUM(it.sgst)::text AS sgst,
             SUM(it.igst)::text AS igst,
             COUNT(*)::int AS "lineCount"
      FROM "QuotationItem" it
      JOIN "Quotation" q ON q.id = it."quotationId"
      WHERE q."businessId" = ${businessId} AND q."deletedAt" IS NULL
        AND q.status IN ('SENT','ACCEPTED','CONVERTED','EXPIRED')
        AND q."date" >= ${range.from} AND q."date" <= ${range.to}
        AND (it."isOptional" = false OR it."includeInTotal" = true)
      GROUP BY 1
      ORDER BY SUM(it.taxable) DESC`,
  ]);

  const cgst = money(summaryAgg._sum.cgstTotal);
  const sgst = money(summaryAgg._sum.sgstTotal);
  const igst = money(summaryAgg._sum.igstTotal);

  return {
    range: { from: range.from, to: range.to },
    summary: {
      quotationCount: summaryAgg._count._all,
      taxable: money(summaryAgg._sum.taxableTotal),
      cgst,
      sgst,
      igst,
      totalGst: cgst + sgst + igst,
      quoted: money(summaryAgg._sum.grandTotal),
      chargesTax: money(summaryAgg._sum.chargesTaxTotal),
    },
    byMonth: series(range, byMonthRows.map((r) => ({ month: r.month, total: r.total, count: 0 }))).map((p) => {
      const row = byMonthRows.find((r) => r.month === p.month);
      return {
        month: p.month,
        taxable: Number(row?.taxable ?? 0),
        cgst: Number(row?.cgst ?? 0),
        sgst: Number(row?.sgst ?? 0),
        igst: Number(row?.igst ?? 0),
        total: Number(row?.total ?? 0),
      };
    }),
    byRate: byRateRows.map((r) => ({
      gstRate: Number(r.gstRate),
      taxable: Number(r.taxable),
      cgst: Number(r.cgst),
      sgst: Number(r.sgst),
      igst: Number(r.igst),
      lineCount: r.lineCount,
    })),
    byHsn: byHsnRows.map((r) => ({
      hsnSac: r.hsnSac,
      taxable: Number(r.taxable),
      cgst: Number(r.cgst),
      sgst: Number(r.sgst),
      igst: Number(r.igst),
      lineCount: r.lineCount,
    })),
  };
}
