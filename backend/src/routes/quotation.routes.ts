import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { asyncHandler, HttpError, notFound } from '../utils/http';
import { validateBody, validateQuery, getQuery } from '../middleware/validate';
import { listQuerySchema, ListQuery } from '../utils/pagination';
import {
  createQuotation, duplicate, getById, list, remove, setStatus, updateQuotation,
} from '../services/quotation.service';
import { optionalText } from '../utils/validators';
import { recordAudit } from '../services/audit.service';
import { getDocCompany, type PdfDoc } from '../services/pdf.helpers';
import { renderDocumentPdf } from '../services/pdf.service';
import { convertQuotationToInvoice, convertQuotationToProforma } from '../services/convert.service';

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

const quotationSchema = z.object({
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
  validateBody(quotationSchema),
  asyncHandler(async (req, res) => {
    const quotation = await createQuotation(req.body);
    recordAudit({ action: 'CREATE', entity: 'Quotation', entityId: quotation.id, summary: `Created quotation ${quotation.number}`, req });
    res.status(201).json(quotation);
  }),
);

router.put(
  '/:id',
  validateBody(quotationSchema),
  asyncHandler(async (req, res) => {
    const quotation = await updateQuotation(req.params.id, req.body);
    recordAudit({ action: 'UPDATE', entity: 'Quotation', entityId: quotation.id, summary: `Updated quotation ${quotation.number}`, req });
    res.json(quotation);
  }),
);

router.patch(
  '/:id/status',
  validateBody(z.object({ status: z.enum(['DRAFT', 'SENT', 'ACCEPTED', 'REJECTED', 'EXPIRED']) })),
  asyncHandler(async (req, res) => {
    const quotation = await setStatus(req.params.id, req.body.status);
    recordAudit({ action: 'STATUS', entity: 'Quotation', entityId: quotation.id, summary: `Quotation ${quotation.number} marked ${quotation.status}`, req });
    res.json(quotation);
  }),
);

router.post(
  '/:id/duplicate',
  asyncHandler(async (req, res) => {
    const copy = await duplicate(req.params.id);
    recordAudit({ action: 'DUPLICATE', entity: 'Quotation', entityId: copy.id, summary: `Duplicated quotation into ${copy.number}`, req });
    res.status(201).json(copy);
  }),
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const result = await remove(req.params.id);
    recordAudit({ action: 'DELETE', entity: 'Quotation', entityId: req.params.id, summary: result.archived ? 'Archived quotation' : 'Deleted draft quotation', req });
    res.json(result);
  }),
);

router.get(
  '/:id/pdf',
  asyncHandler(async (req, res) => {
    const quotation = await getById(req.params.id);
    const company = await getDocCompany(quotation.companySnapshot as never);
    const doc: PdfDoc = {
      title: 'QUOTATION',
      number: quotation.number,
      date: quotation.date,
      meta: quotation.validUntil ? [{ label: 'Valid Until', value: new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }).format(quotation.validUntil) }] : [],
      partyLabel: 'Quotation For',
      party: {
        name: (quotation.customerSnapshot as { name?: string }).name ?? quotation.customer.name,
        gstin: (quotation.customerSnapshot as { gstin?: string }).gstin ?? null,
        address: (quotation.customerSnapshot as { address?: string }).address ?? null,
        mobile: (quotation.customerSnapshot as { mobile?: string }).mobile ?? null,
        email: (quotation.customerSnapshot as { email?: string }).email ?? null,
      },
      placeOfSupply: quotation.customer.state ?? null,
      taxType: quotation.taxType,
      items: quotation.items.map((i) => ({
        name: i.name, description: i.description, hsnSac: i.hsnSac, unit: i.unit,
        quantity: Number(i.quantity), rate: Number(i.rate), discountAmt: Number(i.discountAmt),
        gstRate: Number(i.gstRate), taxable: Number(i.taxable), cgst: Number(i.cgst),
        sgst: Number(i.sgst), igst: Number(i.igst), total: Number(i.total),
      })),
      subtotal: Number(quotation.subtotal),
      discountTotal: Number(quotation.discountTotal),
      taxableTotal: Number(quotation.taxableTotal),
      cgstTotal: Number(quotation.cgstTotal),
      sgstTotal: Number(quotation.sgstTotal),
      igstTotal: Number(quotation.igstTotal),
      freight: Number(quotation.freight),
      roundOff: Number(quotation.roundOff),
      grandTotal: Number(quotation.grandTotal),
      notes: quotation.notes,
      terms: quotation.terms,
    };
    const buffer = await renderDocumentPdf(doc, company);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${quotation.number}.pdf"`);
    res.send(buffer);
  }),
);

router.post(
  '/:id/convert',
  validateBody(z.object({ to: z.enum(['INVOICE', 'PROFORMA']) })),
  asyncHandler(async (req, res) => {
    const source = await getById(req.params.id);
    if (source.status === 'CONVERTED') throw new HttpError(409, 'Quotation is already converted');
    const result =
      req.body.to === 'INVOICE'
        ? await convertQuotationToInvoice(source.id)
        : await convertQuotationToProforma(source.id);
    recordAudit({ action: 'CONVERT', entity: 'Quotation', entityId: source.id, summary: `Converted ${source.number} to ${req.body.to === 'INVOICE' ? result.number : result.number}`, req });
    res.status(201).json(result);
  }),
);

router.get(
  '/:id/link',
  asyncHandler(async (req, res) => {
    const quotation = await prisma.quotation.findFirst({ where: { id: req.params.id, deletedAt: null }, select: { publicToken: true, number: true } });
    if (!quotation) throw notFound('Quotation');
    res.json({ url: `/public/quotations/${quotation.publicToken}`, token: quotation.publicToken, number: quotation.number });
  }),
);

export default router;
