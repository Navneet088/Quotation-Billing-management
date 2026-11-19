import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler, notFound } from '../utils/http';
import { validateBody, validateQuery, getQuery } from '../middleware/validate';
import { listQuerySchema, ListQuery } from '../utils/pagination';
import {
  createPurchaseOrder, duplicate, getById, list, remove, setStatus, updatePurchaseOrder,
} from '../services/purchaseOrder.service';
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

const poSchema = z.object({
  supplierId: z.string().uuid('Select a supplier'),
  date: z.coerce.date().optional(),
  expectedDelivery: z.coerce.date().nullish(),
  pricesIncludeTax: z.coerce.boolean().default(false),
  items: z.array(itemSchema).min(1, 'Add at least one item'),
  freight: z.coerce.number().min(0).default(0),
  freightGstRate: z.coerce.number().min(0).max(100).default(0),
  roundOff: z.coerce.boolean().default(true),
  notes: optionalText,
  terms: optionalText,
});

const fmtDate = (d: Date) => new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }).format(d);

function buildPdfDoc(po: Awaited<ReturnType<typeof getById>>) {
  const snap = po.supplierSnapshot as { name?: string; gstin?: string; address?: string; mobile?: string; email?: string };
  return {
    title: 'PURCHASE ORDER',
    number: po.number,
    date: po.date,
    meta: po.expectedDelivery ? [{ label: 'Expected Delivery', value: fmtDate(po.expectedDelivery) }] : [],
    partyLabel: 'Supplier',
    party: {
      name: snap?.name ?? po.supplier.name,
      gstin: snap?.gstin ?? null,
      address: snap?.address ?? null,
      mobile: snap?.mobile ?? null,
      email: snap?.email ?? null,
    },
    placeOfSupply: po.supplier.state ?? null,
    taxType: po.taxType,
    items: po.items.map((i) => ({
      name: i.name, description: i.description, hsnSac: i.hsnSac, unit: i.unit,
      quantity: Number(i.quantity), rate: Number(i.rate), discountAmt: Number(i.discountAmt),
      gstRate: Number(i.gstRate), taxable: Number(i.taxable), cgst: Number(i.cgst),
      sgst: Number(i.sgst), igst: Number(i.igst), total: Number(i.total),
    })),
    subtotal: Number(po.subtotal),
    discountTotal: Number(po.discountTotal),
    taxableTotal: Number(po.taxableTotal),
    cgstTotal: Number(po.cgstTotal),
    sgstTotal: Number(po.sgstTotal),
    igstTotal: Number(po.igstTotal),
    freight: Number(po.freight),
    roundOff: Number(po.roundOff),
    grandTotal: Number(po.grandTotal),
    notes: po.notes,
    terms: po.terms,
  } satisfies PdfDoc;
}

router.get(
  '/',
  validateQuery(listQuerySchema.extend({ status: z.string().optional(), supplierId: z.string().uuid().optional() })),
  asyncHandler(async (req, res) => {
    const q = getQuery<ListQuery & { status?: string; supplierId?: string }>(req);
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
  validateBody(poSchema),
  asyncHandler(async (req, res) => {
    const po = await createPurchaseOrder(req.body);
    recordAudit({ action: 'CREATE', entity: 'PurchaseOrder', entityId: po.id, summary: `Created purchase order ${po.number}`, req });
    res.status(201).json(po);
  }),
);

router.put(
  '/:id',
  validateBody(poSchema),
  asyncHandler(async (req, res) => {
    const po = await updatePurchaseOrder(req.params.id, req.body);
    recordAudit({ action: 'UPDATE', entity: 'PurchaseOrder', entityId: po.id, summary: `Updated purchase order ${po.number}`, req });
    res.json(po);
  }),
);

router.patch(
  '/:id/status',
  validateBody(z.object({ status: z.enum(['OPEN', 'CLOSED', 'CANCELLED']) })),
  asyncHandler(async (req, res) => {
    const po = await setStatus(req.params.id, req.body.status);
    recordAudit({ action: 'STATUS', entity: 'PurchaseOrder', entityId: po.id, summary: `Purchase order ${po.number} marked ${po.status}`, req });
    res.json(po);
  }),
);

router.post(
  '/:id/duplicate',
  asyncHandler(async (req, res) => {
    const copy = await duplicate(req.params.id);
    recordAudit({ action: 'DUPLICATE', entity: 'PurchaseOrder', entityId: copy.id, summary: `Duplicated purchase order into ${copy.number}`, req });
    res.status(201).json(copy);
  }),
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const result = await remove(req.params.id);
    recordAudit({ action: 'DELETE', entity: 'PurchaseOrder', entityId: req.params.id, summary: result.archived ? 'Archived purchase order' : 'Deleted purchase order', req });
    res.json(result);
  }),
);

router.get(
  '/:id/pdf',
  asyncHandler(async (req, res) => {
    const po = await getById(req.params.id);
    const company = await getDocCompany(po.companySnapshot as never);
    const buffer = await renderDocumentPdf(buildPdfDoc(po), company);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${po.number}.pdf"`);
    res.send(buffer);
  }),
);

// Guard: never let an unmatched verb silently fall through to a wrong route.
router.use(asyncHandler(async () => { throw notFound('Purchase order'); }));

export default router;
