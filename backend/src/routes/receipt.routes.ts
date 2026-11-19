import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler, notFound } from '../utils/http';
import { validateBody, validateQuery, getQuery } from '../middleware/validate';
import { listQuerySchema, ListQuery } from '../utils/pagination';
import { cancelReceipt, createReceipt, getById, list, removeReceipt, type ReceiptInput } from '../services/receipt.service';
import { getDocCompany, type PdfDoc } from '../services/pdf.helpers';
import { renderDocumentPdf } from '../services/pdf.service';
import { optionalText } from '../utils/validators';
import { recordAudit } from '../services/audit.service';

const router = Router();

const receiptSchema = z.object({
  customerId: z.string().uuid('Select a customer'),
  date: z.coerce.date().optional(),
  mode: z.enum(['CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE', 'CARD', 'OTHER']),
  amount: z.coerce.number().positive('Amount must be greater than 0'),
  transactionRef: optionalText,
  remarks: optionalText,
  allocations: z.array(
    z.object({
      invoiceId: z.string().uuid(),
      amount: z.coerce.number().positive(),
    }),
  ).default([]),
});

const fmtDate = (d: Date) => new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }).format(d);

router.get(
  '/',
  validateQuery(listQuerySchema.extend({ customerId: z.string().uuid().optional() })),
  asyncHandler(async (req, res) => {
    const q = getQuery<ListQuery & { customerId?: string }>(req);
    res.json(await list(q));
  }),
);router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    res.json(await getById(req.params.id));
  }),
);

router.post(
  '/',
  validateBody(receiptSchema),
  asyncHandler(async (req, res) => {
    const receipt = await createReceipt(req.body as ReceiptInput);
    recordAudit({ action: 'CREATE', entity: 'PaymentReceipt', entityId: receipt!.id, summary: `Recorded payment ${receipt!.number}`, req });
    res.status(201).json(receipt);
  }),
);

router.post(
  '/:id/cancel',
  asyncHandler(async (req, res) => {
    const receipt = await cancelReceipt(req.params.id);
    recordAudit({ action: 'STATUS', entity: 'PaymentReceipt', entityId: req.params.id, summary: 'Cancelled payment receipt (allocations reversed)', req });
    res.json(receipt);
  }),
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const result = await removeReceipt(req.params.id);
    recordAudit({ action: 'DELETE', entity: 'PaymentReceipt', entityId: req.params.id, summary: 'Archived cancelled receipt', req });
    res.json(result);
  }),
);

router.get(
  '/:id/pdf',
  asyncHandler(async (req, res) => {
    const receipt = await getById(req.params.id);
    if (receipt.cancelledAt) throw notFound('Payment receipt');
    const company = await getDocCompany(receipt.companySnapshot as never);
    const snap = receipt.customerSnapshot as { name?: string; gstin?: string; address?: string; mobile?: string; email?: string };

    // One line per allocation; "on account" receipts get a single advance line.
    const lines = receipt.allocations.length
      ? receipt.allocations.map((a) => ({
          name: `Payment towards invoice ${a.invoice.number}`,
          description: null as string | null,
          hsnSac: null as string | null,
          unit: 'NOS',
          quantity: 1,
          rate: Number(a.amount),
          discountAmt: 0,
          gstRate: 0,
          taxable: Number(a.amount),
          cgst: 0,
          sgst: 0,
          igst: 0,
          total: Number(a.amount),
        }))
      : [{
          name: 'Payment received on account (advance)',
          description: 'Not yet adjusted against a specific invoice' as string | null,
          hsnSac: null as string | null,
          unit: 'NOS',
          quantity: 1,
          rate: Number(receipt.amount),
          discountAmt: 0,
          gstRate: 0,
          taxable: Number(receipt.amount),
          cgst: 0,
          sgst: 0,
          igst: 0,
          total: Number(receipt.amount),
        }];

    const doc: PdfDoc = {
      title: 'PAYMENT RECEIPT',
      number: receipt.number,
      date: receipt.date,
      meta: [
        { label: 'Mode', value: receipt.mode.replace(/_/g, ' ') },
        ...(receipt.transactionRef ? [{ label: 'Ref', value: receipt.transactionRef }] : []),
      ],
      partyLabel: 'Received From',
      party: {
        name: snap?.name ?? receipt.customer.name,
        gstin: snap?.gstin ?? null,
        address: snap?.address ?? null,
        mobile: snap?.mobile ?? null,
        email: snap?.email ?? null,
      },
      placeOfSupply: null,
      taxType: 'NONE',
      items: lines,
      subtotal: Number(receipt.amount),
      discountTotal: 0,
      taxableTotal: Number(receipt.amount),
      cgstTotal: 0,
      sgstTotal: 0,
      igstTotal: 0,
      freight: 0,
      roundOff: 0,
      grandTotal: Number(receipt.amount),
      notes: receipt.remarks ?? null,
      terms: null,
      reference: null,
    };
    const buffer = await renderDocumentPdf(doc, company);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${receipt.number}.pdf"`);
    res.send(buffer);
  }),
);

router.use(asyncHandler(async () => { throw notFound('Payment receipt'); }));

export default router;
