import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler, notFound } from '../utils/http';
import { validateBody, validateQuery, getQuery } from '../middleware/validate';
import { listQuerySchema, ListQuery } from '../utils/pagination';
import {
  createDeliveryNote, getById, list, remove, updateDeliveryNote, type DeliveryNoteInput,
} from '../services/deliveryNote.service';
import { getDocCompany, type PdfDoc } from '../services/pdf.helpers';
import { renderDocumentPdf } from '../services/pdf.service';
import { optionalText } from '../utils/validators';
import { recordAudit } from '../services/audit.service';

const router = Router();

const itemSchema = z.object({
  productId: z.string().uuid().nullish(),
  name: z.string().trim().min(1, 'Item name is required').max(200),
  hsnSac: optionalText,
  unit: z.string().trim().min(1).default('NOS'),
  quantity: z.coerce.number().positive('Quantity must be greater than 0'),
});

const dnSchema = z.object({
  customerId: z.string().uuid('Select a customer').optional(),
  invoiceId: z.string().uuid().nullish(),
  date: z.coerce.date().optional(),
  transportDetails: optionalText,
  vehicleNumber: optionalText,
  receiverName: optionalText,
  remarks: optionalText,
  items: z.array(itemSchema).min(1, 'Add at least one item'),
});

const fmtDate = (d: Date) => new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }).format(d);

function buildPdfDoc(dn: Awaited<ReturnType<typeof getById>>) {
  const snap = dn.customerSnapshot as { name?: string; gstin?: string; address?: string; mobile?: string; email?: string };
  return {
    title: 'DELIVERY NOTE',
    number: dn.number,
    date: dn.date,
    meta: [
      ...(dn.invoice?.number ? [{ label: 'Invoice Ref', value: dn.invoice.number }] : []),
      ...(dn.vehicleNumber ? [{ label: 'Vehicle No', value: dn.vehicleNumber }] : []),
    ],
    partyLabel: 'Deliver To',
    party: {
      name: snap?.name ?? dn.customer.name,
      gstin: snap?.gstin ?? null,
      address: snap?.address ?? null,
      mobile: snap?.mobile ?? null,
      email: snap?.email ?? null,
    },
    taxType: 'NONE',
    hidePricing: true,
    items: dn.items.map((i) => ({
      name: i.name, description: null, hsnSac: i.hsnSac, unit: i.unit,
      quantity: Number(i.quantity), rate: 0, discountAmt: 0, gstRate: 0,
      taxable: 0, cgst: 0, sgst: 0, igst: 0, total: 0,
    })),
    subtotal: 0, discountTotal: 0, taxableTotal: 0, cgstTotal: 0, sgstTotal: 0, igstTotal: 0,
    freight: 0, roundOff: 0, grandTotal: 0,
    notes: dn.remarks,
    terms: null,
    reference: dn.receiverName ? `Received By: ${dn.receiverName}` : null,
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
  validateBody(dnSchema),
  asyncHandler(async (req, res) => {
    const fromInvoiceId = typeof req.query.fromInvoiceId === 'string' ? req.query.fromInvoiceId : undefined;
    const dn = await createDeliveryNote(req.body as DeliveryNoteInput, { fromInvoiceId });
    recordAudit({ action: 'CREATE', entity: 'DeliveryNote', entityId: dn.id, summary: `Created delivery note ${dn.number}`, req });
    res.status(201).json(dn);
  }),
);

router.put(
  '/:id',
  validateBody(dnSchema),
  asyncHandler(async (req, res) => {
    const dn = await updateDeliveryNote(req.params.id, req.body);
    recordAudit({ action: 'UPDATE', entity: 'DeliveryNote', entityId: dn.id, summary: `Updated delivery note ${dn.number}`, req });
    res.json(dn);
  }),
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    await remove(req.params.id);
    recordAudit({ action: 'DELETE', entity: 'DeliveryNote', entityId: req.params.id, summary: 'Deleted delivery note', req });
    res.json({ deleted: true });
  }),
);

router.get(
  '/:id/pdf',
  asyncHandler(async (req, res) => {
    const dn = await getById(req.params.id);
    const company = await getDocCompany(dn.companySnapshot as never);
    const buffer = await renderDocumentPdf(buildPdfDoc(dn), company);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${dn.number}.pdf"`);
    res.send(buffer);
  }),
);

// Guard: never let an unmatched verb silently fall through to a wrong route.
router.use(asyncHandler(async () => { throw notFound('Delivery note'); }));

export default router;
