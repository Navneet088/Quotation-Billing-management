import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler, notFound } from '../utils/http';
import { validateBody, validateQuery, getQuery } from '../middleware/validate';
import { listQuerySchema, ListQuery } from '../utils/pagination';
import {
  createProforma, duplicate, getById, list, remove, setStatus, updateProforma, convertProformaToInvoice,
} from '../services/proforma.service';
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

const proformaSchema = z.object({
  customerId: z.string().uuid('Select a customer'),
  date: z.coerce.date().optional(),
  validUntil: z.coerce.date().nullish(),
  status: z.enum(['DRAFT', 'SENT']).optional(),
  pricesIncludeTax: z.coerce.boolean().default(false),
  items: z.array(itemSchema).min(1, 'Add at least one item'),
  freight: z.coerce.number().min(0).default(0),
  freightGstRate: z.coerce.number().min(0).max(100).default(0),
  roundOff: z.coerce.boolean().default(true),
  notes: optionalText,
  terms: optionalText,
});

const fmtDate = (d: Date) => new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }).format(d);

function buildPdfDoc(proforma: Awaited<ReturnType<typeof getById>>) {
  const snap = proforma.customerSnapshot as { name?: string; gstin?: string; address?: string; mobile?: string; email?: string };
  return {
    title: 'PROFORMA INVOICE',
    number: proforma.number,
    date: proforma.date,
    meta: proforma.validUntil ? [{ label: 'Valid Until', value: fmtDate(proforma.validUntil) }] : [],
    partyLabel: 'Bill To',
    party: {
      name: snap?.name ?? proforma.customer.name,
      gstin: snap?.gstin ?? null,
      address: snap?.address ?? null,
      mobile: snap?.mobile ?? null,
      email: snap?.email ?? null,
    },
    placeOfSupply: proforma.customer.state ?? null,
    taxType: proforma.taxType,
    items: proforma.items.map((i) => ({
      name: i.name, description: i.description, hsnSac: i.hsnSac, unit: i.unit,
      quantity: Number(i.quantity), rate: Number(i.rate), discountAmt: Number(i.discountAmt),
      gstRate: Number(i.gstRate), taxable: Number(i.taxable), cgst: Number(i.cgst),
      sgst: Number(i.sgst), igst: Number(i.igst), total: Number(i.total),
    })),
    subtotal: Number(proforma.subtotal),
    discountTotal: Number(proforma.discountTotal),
    taxableTotal: Number(proforma.taxableTotal),
    cgstTotal: Number(proforma.cgstTotal),
    sgstTotal: Number(proforma.sgstTotal),
    igstTotal: Number(proforma.igstTotal),
    freight: Number(proforma.freight),
    roundOff: Number(proforma.roundOff),
    grandTotal: Number(proforma.grandTotal),
    notes: proforma.notes,
    terms: proforma.terms,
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
  validateBody(proformaSchema),
  asyncHandler(async (req, res) => {
    const proforma = await createProforma(req.body);
    recordAudit({ action: 'CREATE', entity: 'ProformaInvoice', entityId: proforma.id, summary: `Created proforma invoice ${proforma.number}`, req });
    res.status(201).json(proforma);
  }),
);

router.put(
  '/:id',
  validateBody(proformaSchema),
  asyncHandler(async (req, res) => {
    const proforma = await updateProforma(req.params.id, req.body);
    recordAudit({ action: 'UPDATE', entity: 'ProformaInvoice', entityId: proforma.id, summary: `Updated proforma invoice ${proforma.number}`, req });
    res.json(proforma);
  }),
);

router.patch(
  '/:id/status',
  validateBody(z.object({ status: z.enum(['DRAFT', 'SENT', 'CANCELLED']) })),
  asyncHandler(async (req, res) => {
    const proforma = await setStatus(req.params.id, req.body.status);
    recordAudit({ action: 'STATUS', entity: 'ProformaInvoice', entityId: proforma.id, summary: `Proforma ${proforma.number} marked ${proforma.status}`, req });
    res.json(proforma);
  }),
);

router.post(
  '/:id/duplicate',
  asyncHandler(async (req, res) => {
    const copy = await duplicate(req.params.id);
    recordAudit({ action: 'DUPLICATE', entity: 'ProformaInvoice', entityId: copy.id, summary: `Duplicated proforma into ${copy.number}`, req });
    res.status(201).json(copy);
  }),
);

router.post(
  '/:id/convert',
  asyncHandler(async (req, res) => {
    const invoice = await convertProformaToInvoice(req.params.id);
    recordAudit({ action: 'CONVERT', entity: 'ProformaInvoice', entityId: req.params.id, summary: `Converted proforma into invoice ${invoice.number}`, req });
    res.status(201).json(invoice);
  }),
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const result = await remove(req.params.id);
    recordAudit({ action: 'DELETE', entity: 'ProformaInvoice', entityId: req.params.id, summary: result.archived ? 'Archived proforma invoice' : 'Deleted draft proforma invoice', req });
    res.json(result);
  }),
);

router.get(
  '/:id/pdf',
  asyncHandler(async (req, res) => {
    const proforma = await getById(req.params.id);
    const company = await getDocCompany(proforma.companySnapshot as never);
    const buffer = await renderDocumentPdf(buildPdfDoc(proforma), company);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${proforma.number}.pdf"`);
    res.send(buffer);
  }),
);

// Guard: never let an unmatched verb silently fall through to a wrong route.
router.use(asyncHandler(async () => { throw notFound('Proforma invoice'); }));

export default router;
