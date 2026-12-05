import { Router } from 'express';
import { z } from 'zod';
import ExcelJS from 'exceljs';
import { asyncHandler, notFound } from '../utils/http';
import { validateQuery, getQuery } from '../middleware/validate';
import { getExpensesReport, getGstReport, getSalesReport } from '../services/report.service';
import { getQuotationGstReport, getQuotationSalesReport } from '../services/quotation-report.service';

const router = Router();

const rangeQuerySchema = z.object({
  from: z.string().trim().optional(),
  to: z.string().trim().optional(),
});

type RangeQuery = z.infer<typeof rangeQuerySchema>;

/** RFC-4180 cell escaping; a UTF-8 BOM is added by `toCsv` so Excel opens ₹ correctly. */
function csvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function toCsv(rows: unknown[][]): string {
  return `\uFEFF${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}`;
}

function periodLabel(from?: string, to?: string): string {
  const fmt = (value?: string) => (value ? new Date(`${value}T00:00:00`).toLocaleDateString('en-IN') : '—');
  return `${fmt(from)} to ${fmt(to)}`;
}

function sendCsv(res: import('express').Response, filename: string, rows: unknown[][]) {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(toCsv(rows));
}

router.get(
  '/sales',
  validateQuery(rangeQuerySchema),
  asyncHandler(async (req, res) => {
    const { from, to } = getQuery<RangeQuery>(req);
    res.json(await getSalesReport(from, to));
  }),
);

router.get(
  '/gst',
  validateQuery(rangeQuerySchema),
  asyncHandler(async (req, res) => {
    const { from, to } = getQuery<RangeQuery>(req);
    res.json(await getGstReport(from, to));
  }),
);

router.get(
  '/expenses',
  validateQuery(rangeQuerySchema),
  asyncHandler(async (req, res) => {
    const { from, to } = getQuery<RangeQuery>(req);
    res.json(await getExpensesReport(from, to));
  }),
);

/** Quotation-centric reports — V1 hides invoices, so these are the numbers that matter. */
router.get(
  '/quotations',
  validateQuery(rangeQuerySchema),
  asyncHandler(async (req, res) => {
    const { from, to } = getQuery<RangeQuery>(req);
    res.json(await getQuotationSalesReport(from, to));
  }),
);

router.get(
  '/quotations/gst',
  validateQuery(rangeQuerySchema),
  asyncHandler(async (req, res) => {
    const { from, to } = getQuery<RangeQuery>(req);
    res.json(await getQuotationGstReport(from, to));
  }),
);

router.get(
  '/quotations/export',
  validateQuery(rangeQuerySchema.extend({ kind: z.enum(['sales', 'gst']).default('sales') })),
  asyncHandler(async (req, res) => {
    const { from, to, kind } = getQuery<RangeQuery & { kind: 'sales' | 'gst' }>(req);
    const period = periodLabel(from, to);
    const suffix = `${from ?? 'start'}_to_${to ?? 'today'}`;

    if (kind === 'gst') {
      const report = await getQuotationGstReport(from, to);
      const s = report.summary;
      const rows: unknown[][] = [
        ['GST Summary — Quotations'],
        ['Period', period],
        [],
        ['Quotations', 'Taxable', 'CGST', 'SGST', 'IGST', 'Total GST', 'Quoted'],
        [s.quotationCount, s.taxable, s.cgst, s.sgst, s.igst, s.totalGst, s.quoted],
        [],
        ['Month', 'Taxable', 'CGST', 'SGST', 'IGST', 'Total'],
        ...report.byMonth.map((m) => [m.month, m.taxable, m.cgst, m.sgst, m.igst, m.total]),
        [],
        ['GST rate %', 'Taxable', 'CGST', 'SGST', 'IGST', 'Lines'],
        ...report.byRate.map((r) => [r.gstRate, r.taxable, r.cgst, r.sgst, r.igst, r.lineCount]),
        [],
        ['HSN / SAC', 'Taxable', 'CGST', 'SGST', 'IGST', 'Lines'],
        ...report.byHsn.map((r) => [r.hsnSac, r.taxable, r.cgst, r.sgst, r.igst, r.lineCount]),
      ];
      sendCsv(res, `quotation-gst-report-${suffix}.csv`, rows);
      return;
    }

    const report = await getQuotationSalesReport(from, to);
    const k = report.kpis;
    const rows: unknown[][] = [
      ['Quotation Sales Report'],
      ['Period', period],
      [],
      ['Metric', 'Value'],
      ['Quoted total', k.quotedTotal],
      ['Quotations counted', k.quotationCount],
      ['Average quotation value', k.averageValue],
      ['Won total (accepted + converted)', k.wonTotal],
      ['Won quotations', k.wonCount],
      ['Quotation conversion %', k.conversionRate],
      ['Value conversion %', k.valueConversionRate],
      ['Drafts', k.draftCount],
      ['Sent', k.sentCount],
      ['Accepted', k.acceptedCount],
      ['Converted', k.convertedCount],
      ['Rejected', k.rejectedCount],
      ['Expired', k.expiredCount],
      [],
      ['Month', 'Quoted', 'Won', 'Quotations'],
      ...report.charts.monthly.map((m) => [m.month, m.quoted, m.won, m.count]),
      [],
      ['Top customer', 'Quotations', 'Quoted', 'Won'],
      ...report.topCustomers.map((c) => [c.name, c.quotationCount, c.total, c.wonTotal]),
      [],
      ['Top item', 'Lines', 'Quantity', 'Amount'],
      ...report.topProducts.map((p) => [p.name, p.count, p.quantity, p.amount]),
      [],
      ['Recent quotation', 'Customer', 'Date', 'Status', 'Total'],
      ...report.recentQuotations.map((q) => [
        q.number,
        q.customerName,
        new Date(q.date).toISOString().slice(0, 10),
        q.status,
        q.grandTotal,
      ]),
    ];
    sendCsv(res, `quotation-sales-report-${suffix}.csv`, rows);
  }),
);

/** Excel export of whichever report is requested. */
router.get(
  '/:kind/export',
  validateQuery(rangeQuerySchema),
  asyncHandler(async (req, res) => {
    const kind = String(req.params.kind);
    if (!['sales', 'gst', 'expenses'].includes(kind)) throw notFound('Report');

    const { from, to } = getQuery<RangeQuery>(req);
    const range = `${from ? new Date(from).toISOString().slice(0, 10) : 'start'}_to_${to ? new Date(to).toISOString().slice(0, 10) : 'today'}`;
    const wb = new ExcelJS.Workbook();
    wb.created = new Date();
    const money = '#,##0.00';

    if (kind === 'sales') {
      const report = await getSalesReport(from, to);
      const ws = wb.addWorksheet('Sales & Collections');
      ws.columns = [{ width: 28 }, { width: 16 }, { width: 16 }, { width: 16 }, { width: 16 }, { width: 16 }, { width: 14 }];
      ws.addRow(['Sales & Collections Report']).font = { bold: true, size: 14 };
      ws.addRow([`Period: ${range}`]);
      ws.addRow([]);
      ws.addRow(['KPI', 'Value']).eachCell((c) => { c.font = { bold: true }; });
      const kpis: [string, string | number][] = [
        ['Quoted total', report.kpis.quotedTotal],
        ['Quotations', report.kpis.quotationCount],
        ['Invoiced total', report.kpis.invoicedTotal],
        ['Invoices', report.kpis.invoiceCount],
        ['Received total', report.kpis.receivedTotal],
        ['Receipts', report.kpis.receiptCount],
        ['Outstanding', report.kpis.outstanding],
        ['Expenses total', report.kpis.expensesTotal],
        ['Net profit', report.kpis.netProfit],
        ['Quote conversion %', report.kpis.conversionRate],
      ];
      for (const [label, value] of kpis) ws.addRow([label, value]).getCell(2).numFmt = money;
      ws.addRow([]);
      ws.addRow(['Month', 'Quoted', 'Invoiced', 'Received']).eachCell((c) => { c.font = { bold: true }; });
      for (const m of report.charts.monthly) ws.addRow([m.month, m.quoted, m.invoiced, m.received]);
      ws.addRow([]);
      ws.addRow(['Top customer', 'Invoices', 'Invoiced']).eachCell((c) => { c.font = { bold: true }; });
      for (const c of report.topCustomers) ws.addRow([c.name, c.invoiceCount, Number(c.total)]);
      ws.addRow([]);
      ws.addRow(['Outstanding invoice', 'Customer', 'Date', 'Status', 'Total', 'Balance due']).eachCell((c) => { c.font = { bold: true }; });
      for (const inv of report.outstandingInvoices) {
        ws.addRow([inv.number, inv.customerName, new Date(inv.date).toISOString().slice(0, 10), inv.status, inv.grandTotal, inv.balanceDue]);
      }
      ws.getColumn(2).numFmt = money; // value column for KPIs
    }

    if (kind === 'gst') {
      const report = await getGstReport(from, to);
      const ws = wb.addWorksheet('GST Summary');
      ws.columns = [{ width: 24 }, { width: 18 }, { width: 18 }, { width: 18 }, { width: 18 }, { width: 18 }];
      const s = report.summary;
      ws.addRow(['GST Report']).font = { bold: true, size: 14 };
      ws.addRow([`Period: ${range}`]);
      ws.addRow([]);
      ws.addRow(['Invoices', 'Taxable', 'CGST', 'SGST', 'IGST', 'Total GST']).eachCell((c) => { c.font = { bold: true }; });
      ws.addRow([s.invoiceCount, s.taxable, s.cgst, s.sgst, s.igst, s.totalGst]).eachCell((c, i) => { if (i > 1) c.numFmt = money; });
      ws.addRow([]);
      ws.addRow(['Month', 'Taxable', 'CGST', 'SGST', 'IGST', 'Total']).eachCell((c) => { c.font = { bold: true }; });
      for (const m of report.byMonth) ws.addRow([m.month, m.taxable, m.cgst, m.sgst, m.igst, m.total]);
      ws.addRow([]);
      ws.addRow(['GST rate %', 'Taxable', 'CGST', 'SGST', 'IGST', 'Lines']).eachCell((c) => { c.font = { bold: true }; });
      for (const r of report.byRate) ws.addRow([r.gstRate, r.taxable, r.cgst, r.sgst, r.igst, r.lineCount]);
    }

    if (kind === 'expenses') {
      const report = await getExpensesReport(from, to);
      const ws = wb.addWorksheet('Expenses');
      ws.columns = [{ width: 24 }, { width: 12 }, { width: 16 }, { width: 16 }, { width: 10 }];
      ws.addRow(['Expenses Report']).font = { bold: true, size: 14 };
      ws.addRow([`Period: ${range}`]);
      ws.addRow([]);
      ws.addRow(['Total spend', report.total]).eachCell((c, i) => { if (i === 2) c.numFmt = money; });
      ws.addRow(['GST paid', report.gstTotal]).eachCell((c, i) => { if (i === 2) c.numFmt = money; });
      ws.addRow([]);
      ws.addRow(['Category', 'Entries', 'GST paid', 'Amount']).eachCell((c) => { c.font = { bold: true }; });
      for (const c of report.byCategory) ws.addRow([c.category, c.count, c.gst, c.amount]);
      ws.addRow([]);
      ws.addRow(['Month', 'Spend', 'GST']).eachCell((c) => { c.font = { bold: true }; });
      for (const m of report.byMonth) ws.addRow([m.month, m.total, m.gst]);
    }

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${kind}-report-${range}.xlsx"`);
    res.send(await wb.xlsx.writeBuffer());
  }),
);

// Guard: never let an unmatched verb silently fall through to a wrong route.
router.use(asyncHandler(async () => { throw notFound('Report'); }));

export default router;
