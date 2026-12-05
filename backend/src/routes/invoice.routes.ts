import { Router } from 'express';
import { randomUUID } from 'crypto';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { asyncHandler, HttpError, notFound } from '../utils/http';
import { validateBody, validateQuery, getQuery } from '../middleware/validate';
import { listQuerySchema, ListQuery } from '../utils/pagination';
import {
  createInvoice, duplicateInvoice, getById, list, removeInvoice, setInvoiceStatus, updateInvoice,
} from '../services/invoice.service';
import { getDocCompany, type PdfDoc } from '../services/pdf.helpers';
import { renderDocumentPdf } from '../services/pdf.service';
import { optionalText } from '../utils/validators';
import { recordAudit } from '../services/audit.service';

const router = Router();

const itemSchema = z.object({
  productId: z.string().uuid().nullish(),
  name: z.string().trim().min(1, 'Item name is required').max(200),
  description: optionalText,
  hsnSac: optionalText,
  unit: z.string().trim().min(1).default('NOS'),
  quantity: z.coerce.number().positive('Quantity must be greater than 0'),
  rate: z.coerce.number().min(0),
  discountPct: z.coerce.number().min(0).max(100).default(0),
  discountAmt: z.coerce.number().min(0).default(0),
  gstRate: z.coerce.number().min(0).max(100).default(0),
});

const invoiceSchema = z.object({
  customerId: z.string().uuid('Select a customer'),
  date: z.coerce.date().optional(),
  dueDate: z.coerce.date().nullish(),
  status: z.enum(['DRAFT', 'UNPAID']).optional(),
  pricesIncludeTax: z.coerce.boolean().default(false),
  paymentTerms: optionalText,
  transportDetails: optionalText,
  vehicleNumber: optionalText,
  items: z.array(itemSchema).min(1, 'Add at least one item'),
  freight: z.coerce.number().min(0).default(0),
  freightGstRate: z.coerce.number().min(0).max(100).default(0),
  roundOff: z.coerce.boolean().default(true),
  notes: optionalText,
  terms: optionalText,
});

const fmtDate = (d: Date) => new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }).format(d);

function buildPdfDoc(invoice: Awaited<ReturnType<typeof getById>>) {
  const snap = invoice.customerSnapshot as { name?: string; gstin?: string; address?: string; mobile?: string; email?: string };
  return {
    title: 'TAX INVOICE',
    number: invoice.number,
    date: invoice.date,
    meta: [
      ...(invoice.dueDate ? [{ label: 'Due Date', value: fmtDate(invoice.dueDate) }] : []),
      ...(invoice.paymentTerms ? [{ label: 'Terms', value: invoice.paymentTerms }] : []),
    ],
    partyLabel: 'Bill To',
    party: {
      name: snap?.name ?? invoice.customer.name,
      gstin: snap?.gstin ?? null,
      address: snap?.address ?? null,
      mobile: snap?.mobile ?? null,
      email: snap?.email ?? null,
    },
    placeOfSupply: invoice.customer.state ?? null,
    taxType: invoice.taxType,
    items: invoice.items.map((i) => ({
      name: i.name, description: i.description, hsnSac: i.hsnSac, unit: i.unit,
      quantity: Number(i.quantity), rate: Number(i.rate), discountAmt: Number(i.discountAmt),
      gstRate: Number(i.gstRate), taxable: Number(i.taxable), cgst: Number(i.cgst),
      sgst: Number(i.sgst), igst: Number(i.igst), total: Number(i.total),
    })),
    subtotal: Number(invoice.subtotal),
    discountTotal: Number(invoice.discountTotal),
    taxableTotal: Number(invoice.taxableTotal),
    cgstTotal: Number(invoice.cgstTotal),
    sgstTotal: Number(invoice.sgstTotal),
    igstTotal: Number(invoice.igstTotal),
    freight: Number(invoice.freight),
    roundOff: Number(invoice.roundOff),
    grandTotal: Number(invoice.grandTotal),
    notes: invoice.notes,
    terms: invoice.terms,
    reference: null,
  } satisfies PdfDoc;
}

router.get(
  '/',
  validateQuery(listQuerySchema.extend({ status: z.string().optional(), customerId: z.string().uuid().optional() })),
  asyncHandler(async (req, res) => {
    const q = getQuery<ListQuery & { status?: string; customerId?: string }>(req);
    res.json(await list(q));
  }),
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    res.json(await getById(req.params.id));
  }),
);

router.post(
  '/',
  validateBody(invoiceSchema),
  asyncHandler(async (req, res) => {
    const invoice = await createInvoice(req.body);
    recordAudit({ action: 'CREATE', entity: 'Invoice', entityId: invoice.id, summary: `Created invoice ${invoice.number}`, req });
    res.status(201).json(invoice);
  }),
);

router.put(
  '/:id',
  validateBody(invoiceSchema),
  asyncHandler(async (req, res) => {
    const invoice = await updateInvoice(req.params.id, req.body);
    recordAudit({ action: 'UPDATE', entity: 'Invoice', entityId: invoice.id, summary: `Updated invoice ${invoice.number}`, req });
    res.json(invoice);
  }),
);

router.patch(
  '/:id/status',
  validateBody(z.object({ status: z.enum(['UNPAID', 'CANCELLED']) })),
  asyncHandler(async (req, res) => {
    const invoice = await setInvoiceStatus(req.params.id, req.body.status);
    recordAudit({ action: 'STATUS', entity: 'Invoice', entityId: invoice.id, summary: `Invoice ${invoice.number} marked ${invoice.status}`, req });
    res.json(invoice);
  }),
);

router.post(
  '/:id/duplicate',
  asyncHandler(async (req, res) => {
    const copy = await duplicateInvoice(req.params.id);
    recordAudit({ action: 'DUPLICATE', entity: 'Invoice', entityId: copy.id, summary: `Duplicated invoice into ${copy.number}`, req });
    res.status(201).json(copy);
  }),
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const result = await removeInvoice(req.params.id);
    recordAudit({ action: 'DELETE', entity: 'Invoice', entityId: req.params.id, summary: result.archived ? 'Archived invoice' : 'Deleted draft invoice', req });
    res.json(result);
  }),
);

router.get(
  '/:id/pdf',
  asyncHandler(async (req, res) => {
    const invoice = await getById(req.params.id);
    const company = await getDocCompany(invoice.companySnapshot as never);
    const buffer = await renderDocumentPdf(buildPdfDoc(invoice), company);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${invoice.number}.pdf"`);
    res.send(buffer);
  }),
);

// Shareable customer link. The token is minted lazily on first share so only
// invoices the owner actually shares become reachable without auth.
router.get(
  '/:id/link',
  asyncHandler(async (req, res) => {
    let invoice = await prisma.invoice.findFirst({ where: { id: req.params.id, deletedAt: null }, select: { publicToken: true, number: true } });
    if (!invoice) throw notFound('Invoice');
    if (!invoice.publicToken) {
      invoice = await prisma.invoice.update({
        where: { id: req.params.id },
        data: { publicToken: randomUUID() },
        select: { publicToken: true, number: true },
      });
    }
    res.json({ url: `/public/invoices/${invoice.publicToken}`, token: invoice.publicToken, number: invoice.number });
  }),
);

// Guard: never let an unmatched verb silently fall through to a wrong route.
router.use(asyncHandler(async () => { throw notFound('Invoice'); }));

export default router;
