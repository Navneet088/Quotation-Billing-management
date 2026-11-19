import { Router } from 'express';
import { z } from 'zod';
import ExcelJS from 'exceljs';
import { asyncHandler, notFound } from '../utils/http';
import { validateQuery, getQuery } from '../middleware/validate';
import { getExpensesReport, getGstReport, getSalesReport } from '../services/report.service';

const router = Router();

const rangeQuerySchema = z.object({
  from: z.string().trim().optional(),
  to: z.string().trim().optional(),
});

type RangeQuery = z.infer<typeof rangeQuerySchema>;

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
