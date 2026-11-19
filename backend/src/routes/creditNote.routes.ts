import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler, notFound } from '../utils/http';
import { validateBody, validateQuery, getQuery } from '../middleware/validate';
import { listQuerySchema, ListQuery } from '../utils/pagination';
import {
  createCreditNote, getById, list, remove, updateCreditNote,
} from '../services/creditNote.service';
import { getDocCompany, type PdfDoc } from '../services/pdf.helpers';
import { renderDocumentPdf } from '../services/pdf.service';
import { optionalText } from '../utils/validators';
import { recordAudit } from '../services/audit.service';

const router = Router();

const itemSchema = z.object({
  name: z.string().trim().min(1, 'Item name is required').max(200),
  hsnSac: optionalText,
  unit: z.string().trim().min(1).default('NOS'),
  quantity: z.coerce.number().positive('Quantity must be greater than 0'),
  rate: z.coerce.number().min(0),
  gstRate: z.coerce.number().min(0).max(100).default(0),
});

const creditNoteSchema = z.object({
  customerId: z.string().uuid('Select a customer'),
  invoiceId: z.string().uuid().nullish(),
  date: z.coerce.date().optional(),
  reason: optionalText,
  items: z.array(itemSchema).min(1, 'Add at least one item'),
  roundOff: z.coerce.boolean().default(true),
});

const fmtDate = (d: Date) => new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }).format(d);

function buildPdfDoc(cn: Awaited<ReturnType<typeof getById>>) {
  const snap = cn.customerSnapshot as { name?: string; gstin?: string; address?: string; mobile?: string; email?: string };
  return {
    title: 'CREDIT NOTE',
    number: cn.number,
    date: cn.date,
    meta: [
      ...(cn.invoice?.number ? [{ label: 'Invoice Ref', value: cn.invoice.number }] : []),
      ...(cn.reason ? [{ label: 'Reason', value: cn.reason.slice(0, 40) }] : []),
    ],
    partyLabel: 'Bill To',
    party: {
      name: snap?.name ?? cn.customer.name,
      gstin: snap?.gstin ?? null,
      address: snap?.address ?? null,
      mobile: snap?.mobile ?? null,
      email: snap?.email ?? null,
    },
    placeOfSupply: cn.customer.state ?? null,
    taxType: cn.taxType,
    items: cn.items.map((i) => ({
      name: i.name, description: null, hsnSac: i.hsnSac, unit: i.unit,
      quantity: Number(i.quantity), rate: Number(i.rate), discountAmt: 0,
      gstRate: Number(i.gstRate), taxable: Number(i.taxable), cgst: Number(i.cgst),
      sgst: Number(i.sgst), igst: Number(i.igst), total: Number(i.total),
    })),
    subtotal: Number(cn.taxableTotal),
    discountTotal: 0,
    taxableTotal: Number(cn.taxableTotal),
    cgstTotal: Number(cn.cgstTotal),
    sgstTotal: Number(cn.sgstTotal),
    igstTotal: Number(cn.igstTotal),
    freight: 0,
    roundOff: Number(cn.roundOff),
    grandTotal: Number(cn.grandTotal),
    notes: cn.reason ? `Reason for credit: ${cn.reason}` : null,
    terms: null,
    reference: null,
  } satisfies PdfDoc;
}

router.get(
  '/',
  validateQuery(listQuerySchema.extend({
    customerId: z.string().uuid().optional(),
    invoiceId: z.string().uuid().optional(),
  })),
  asyncHandler(async (req, res) => {
    const q = getQuery<ListQuery & { customerId?: string; invoiceId?: string }>(req);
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
  validateBody(creditNoteSchema),
  asyncHandler(async (req, res) => {
    const cn = await createCreditNote(req.body);
    recordAudit({ action: 'CREATE', entity: 'CreditNote', entityId: cn.id, summary: `Created credit note ${cn.number}`, req });
    res.status(201).json(cn);
  }),
);

router.put(
  '/:id',
  validateBody(creditNoteSchema),
  asyncHandler(async (req, res) => {
    const cn = await updateCreditNote(req.params.id, req.body);
    recordAudit({ action: 'UPDATE', entity: 'CreditNote', entityId: cn.id, summary: `Updated credit note ${cn.number}`, req });
    res.json(cn);
  }),
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const result = await remove(req.params.id);
    recordAudit({ action: 'DELETE', entity: 'CreditNote', entityId: req.params.id, summary: result.archived ? 'Archived credit note (reversed in ledger)' : 'Deleted standalone credit note', req });
    res.json(result);
  }),
);

router.get(
  '/:id/pdf',
  asyncHandler(async (req, res) => {
    const cn = await getById(req.params.id);
    const company = await getDocCompany(cn.companySnapshot as never);
    const buffer = await renderDocumentPdf(buildPdfDoc(cn), company);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${cn.number}.pdf"`);
    res.send(buffer);
  }),
);

// Guard: never let an unmatched verb silently fall through to a wrong route.
router.use(asyncHandler(async () => { throw notFound('Credit note'); }));

export default router;
