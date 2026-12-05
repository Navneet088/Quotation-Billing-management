import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { asyncHandler, HttpError, notFound } from '../utils/http';
import { validateBody, validateQuery, getQuery } from '../middleware/validate';
import { listQuerySchema, ListQuery } from '../utils/pagination';
import {
  createQuotation, duplicate, getById, list, listRevisions, remove, restoreRevision, setStatus, updateQuotation,
} from '../services/quotation.service';
import { optionalText } from '../utils/validators';
import { recordAudit } from '../services/audit.service';
import { notify } from '../services/notification.service';
import { buildQuotationPdf } from '../services/quotation-pdf.service';
import { sendQuotationEmail } from '../services/email.service';
import { convertQuotationToInvoice, convertQuotationToProforma } from '../services/convert.service';
import { businessId, userId } from '../middleware/auth';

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
  isOptional: z.coerce.boolean().default(false),
  includeInTotal: z.coerce.boolean().default(false),
});

const chargeSchema = z.object({
  name: z.string().trim().min(1, 'Charge name is required').max(120),
  amount: z.coerce.number().min(0).default(0),
  isTaxable: z.coerce.boolean().default(false),
  gstRate: z.coerce.number().min(0).max(100).default(0),
});

const quotationSchema = z.object({
  customerId: z.string().uuid('Select a customer'),
  date: z.coerce.date().optional(),
  validUntil: z.coerce.date().nullish(),
  status: z.enum(['DRAFT', 'SENT']).optional(),
  pricesIncludeTax: z.coerce.boolean().default(false),
  subject: optionalText,
  projectName: optionalText,
  referenceNumber: optionalText,
  overallDiscountType: z.enum(['NONE', 'PERCENT', 'AMOUNT']).default('NONE'),
  overallDiscountValue: z.coerce.number().min(0).default(0),
  items: z.array(itemSchema).min(1, 'Add at least one item'),
  charges: z.array(chargeSchema).default([]),
  freight: z.coerce.number().min(0).default(0),
  freightGstRate: z.coerce.number().min(0).max(100).default(0),
  roundOff: z.coerce.boolean().default(true),
  notes: optionalText,
  terms: optionalText,
  paymentTerms: optionalText,
  deliveryTimeline: optionalText,
  warranty: optionalText,
  additionalInstructions: optionalText,
  pdfLanguage: z.enum(['EN', 'HI']).default('EN'),
  // Built-in key (classic/modern/minimal) or a saved custom template id.
  template: z.string().trim().min(1).max(64).default('classic'),
});

router.get(
  '/',
  validateQuery(listQuerySchema.extend({
    status: z.string().optional(),
    customerId: z.string().uuid().optional(),
    dateFrom: z.string().optional(),
    dateTo: z.string().optional(),
    minAmount: z.string().optional(),
    maxAmount: z.string().optional(),
  })),
  asyncHandler(async (req, res) => {
    const q = getQuery<ListQuery & { status?: string; customerId?: string; dateFrom?: string; dateTo?: string; minAmount?: string; maxAmount?: string }>(req);
    res.json(await list(q, businessId(req)));
  }),
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    res.json(await getById(req.params.id, businessId(req)));
  }),
);

router.post(
  '/',
  validateBody(quotationSchema),
  asyncHandler(async (req, res) => {
    const quotation = await createQuotation(req.body, businessId(req));
    recordAudit({ action: 'CREATE', entity: 'Quotation', entityId: quotation.id, summary: `Created quotation ${quotation.number}`, req });
    await notify({ title: `Quotation created: ${quotation.number}`, message: 'Draft saved and ready to share.', type: 'SYSTEM', refType: 'QUOTATION', refId: quotation.id, req });
    res.status(201).json(quotation);
  }),
);

router.put(
  '/:id',
  validateBody(quotationSchema),
  asyncHandler(async (req, res) => {
    const quotation = await updateQuotation(req.params.id, req.body, businessId(req), req.auth?.email);
    recordAudit({ action: 'UPDATE', entity: 'Quotation', entityId: quotation.id, summary: `Updated quotation ${quotation.number}`, req });
    res.json(quotation);
  }),
);

router.patch(
  '/:id/status',
  validateBody(z.object({ status: z.enum(['DRAFT', 'SENT', 'ACCEPTED', 'REJECTED', 'EXPIRED']) })),
  asyncHandler(async (req, res) => {
    const quotation = await setStatus(req.params.id, req.body.status, req.auth?.email, businessId(req));
    recordAudit({ action: 'STATUS', entity: 'Quotation', entityId: quotation.id, summary: `Quotation ${quotation.number} marked ${quotation.status}`, req });
    await notify({ title: `Quotation ${quotation.number} marked ${quotation.status.toLowerCase()}`, type: 'SYSTEM', refType: 'QUOTATION', refId: quotation.id, req });
    res.json(quotation);
  }),
);

router.get(
  '/:id/revisions',
  asyncHandler(async (req, res) => {
    res.json(await listRevisions(req.params.id, businessId(req)));
  }),
);

router.post(
  '/:id/revisions/:revisionId/restore',
  asyncHandler(async (req, res) => {
    const quotation = await restoreRevision(req.params.id, req.params.revisionId, businessId(req), req.auth?.email);
    recordAudit({ action: 'UPDATE', entity: 'Quotation', entityId: quotation.id, summary: `Restored revision of ${quotation.number}`, req });
    res.json(quotation);
  }),
);

router.post(
  '/:id/duplicate',
  asyncHandler(async (req, res) => {
    const copy = await duplicate(req.params.id, businessId(req));
    recordAudit({ action: 'DUPLICATE', entity: 'Quotation', entityId: copy.id, summary: `Duplicated quotation into ${copy.number}`, req });
    res.status(201).json(copy);
  }),
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const result = await remove(req.params.id, businessId(req));
    recordAudit({ action: 'DELETE', entity: 'Quotation', entityId: req.params.id, summary: result.archived ? 'Archived quotation' : 'Deleted draft quotation', req });
    await notify({ title: result.archived ? 'Quotation archived' : 'Draft quotation deleted', type: 'SYSTEM', req });
    res.json(result);
  }),
);

router.get(
  '/:id/pdf',
  asyncHandler(async (req, res) => {
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
    const { buffer, quotation } = await buildQuotationPdf(req.params.id, businessId(req), { publicBaseUrl: origin });
    await notify({ title: `PDF generated: ${quotation.number}`, type: 'SYSTEM', refType: 'QUOTATION', refId: quotation.id, req });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${quotation.number}.pdf"`);
    res.send(buffer);
  }),
);

router.post(
  '/:id/email',
  validateBody(z.object({
    to: z.string().trim().email('Enter a valid email address'),
    subject: z.string().trim().max(200).nullable().optional(),
    message: z.string().trim().max(4000).nullable().optional(),
  })),
  asyncHandler(async (req, res) => {
    const result = await sendQuotationEmail(req.params.id, req.body, businessId(req));
    recordAudit({ action: 'EMAIL', entity: 'Quotation', entityId: req.params.id, summary: `Emailed quotation PDF to ${result.to}`, req });
    await notify({ title: 'Quotation emailed', message: `PDF sent to ${result.to}`, type: 'SYSTEM', refType: 'QUOTATION', refId: req.params.id, req });
    res.json(result);
  }),
);

router.post(
  '/:id/convert',
  validateBody(z.object({ to: z.enum(['INVOICE', 'PROFORMA']) })),
  asyncHandler(async (req, res) => {
    const source = await getById(req.params.id, businessId(req));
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
    const quotation = await prisma.quotation.findFirst({
      where: { id: req.params.id, businessId: businessId(req), deletedAt: null },
      select: { publicToken: true, number: true },
    });
    if (!quotation) throw notFound('Quotation');
    res.json({ url: `/public/quotations/${quotation.publicToken}`, token: quotation.publicToken, number: quotation.number });
  }),
);

export default router;
