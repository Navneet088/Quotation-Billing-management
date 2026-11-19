import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler, notFound } from '../utils/http';
import { validateBody, validateQuery, getQuery } from '../middleware/validate';
import { listQuerySchema, ListQuery } from '../utils/pagination';
import {
  createDebitNote, getById, list, remove, updateDebitNote,
} from '../services/debitNote.service';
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

const debitNoteSchema = z.object({
  supplierId: z.string().uuid('Select a supplier'),
  date: z.coerce.date().optional(),
  reason: optionalText,
  items: z.array(itemSchema).min(1, 'Add at least one item'),
  roundOff: z.coerce.boolean().default(true),
});

const fmtDate = (d: Date) => new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }).format(d);

function buildPdfDoc(dbn: Awaited<ReturnType<typeof getById>>) {
  const snap = dbn.supplierSnapshot as { name?: string; gstin?: string; address?: string; mobile?: string; email?: string };
  return {
    title: 'DEBIT NOTE',
    number: dbn.number,
    date: dbn.date,
    meta: dbn.reason ? [{ label: 'Reason', value: dbn.reason.slice(0, 40) }] : [],
    partyLabel: 'Supplier',
    party: {
      name: snap?.name ?? dbn.supplier.name,
      gstin: snap?.gstin ?? null,
      address: snap?.address ?? null,
      mobile: snap?.mobile ?? null,
      email: snap?.email ?? null,
    },
    placeOfSupply: dbn.supplier.state ?? null,
    taxType: dbn.taxType,
    items: dbn.items.map((i) => ({
      name: i.name, description: null, hsnSac: i.hsnSac, unit: i.unit,
      quantity: Number(i.quantity), rate: Number(i.rate), discountAmt: 0,
      gstRate: Number(i.gstRate), taxable: Number(i.taxable), cgst: Number(i.cgst),
      sgst: Number(i.sgst), igst: Number(i.igst), total: Number(i.total),
    })),
    subtotal: Number(dbn.taxableTotal),
    discountTotal: 0,
    taxableTotal: Number(dbn.taxableTotal),
    cgstTotal: Number(dbn.cgstTotal),
    sgstTotal: Number(dbn.sgstTotal),
    igstTotal: Number(dbn.igstTotal),
    freight: 0,
    roundOff: Number(dbn.roundOff),
    grandTotal: Number(dbn.grandTotal),
    notes: dbn.reason ? `Reason for debit: ${dbn.reason}` : null,
    terms: null,
    reference: null,
  } satisfies PdfDoc;
}

router.get(
  '/',
  validateQuery(listQuerySchema.extend({ supplierId: z.string().uuid().optional() })),
  asyncHandler(async (req, res) => {
    const q = getQuery<ListQuery & { supplierId?: string }>(req);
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
  validateBody(debitNoteSchema),
  asyncHandler(async (req, res) => {
    const dbn = await createDebitNote(req.body);
    recordAudit({ action: 'CREATE', entity: 'DebitNote', entityId: dbn.id, summary: `Created debit note ${dbn.number}`, req });
    res.status(201).json(dbn);
  }),
);

router.put(
  '/:id',
  validateBody(debitNoteSchema),
  asyncHandler(async (req, res) => {
    const dbn = await updateDebitNote(req.params.id, req.body);
    recordAudit({ action: 'UPDATE', entity: 'DebitNote', entityId: dbn.id, summary: `Updated debit note ${dbn.number}`, req });
    res.json(dbn);
  }),
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    await remove(req.params.id);
    recordAudit({ action: 'DELETE', entity: 'DebitNote', entityId: req.params.id, summary: 'Archived debit note (reversed in ledger)', req });
    res.json({ archived: true });
  }),
);

router.get(
  '/:id/pdf',
  asyncHandler(async (req, res) => {
    const dbn = await getById(req.params.id);
    const company = await getDocCompany(dbn.companySnapshot as never);
    const buffer = await renderDocumentPdf(buildPdfDoc(dbn), company);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${dbn.number}.pdf"`);
    res.send(buffer);
  }),
);

// Guard: never let an unmatched verb silently fall through to a wrong route.
router.use(asyncHandler(async () => { throw notFound('Debit note'); }));

export default router;
