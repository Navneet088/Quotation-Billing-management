import { Router } from 'express';
import path from 'path';
import { z } from 'zod';
import { asyncHandler, notFound } from '../utils/http';
import { validateQuery, getQuery } from '../middleware/validate';
import { listQuerySchema, ListQuery } from '../utils/pagination';
import {
  createExpense, getById, list, remove, updateExpense, type ExpenseInput,
} from '../services/expense.service';
import { documentUpload } from '../config/upload';
import { contentTypeForKey, readUpload, storeUpload } from '../services/storage.service';
import { recordAudit } from '../services/audit.service';

const router = Router();

// Expenses are created/edited as multipart form-data so a bill image or PDF can ride along.
const expenseSchema = z.object({
  date: z.coerce.date().optional(),
  category: z.string().trim().min(1, 'Category is required').max(80),
  description: z.string().trim().max(500).optional().transform((v) => v || undefined),
  amount: z.coerce.number().positive('Amount must be greater than 0'),
  gstAmount: z.coerce.number().min(0).default(0),
  mode: z.enum(['CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE', 'CARD', 'OTHER']).default('CASH'),
  supplierId: z.union([z.string().uuid(), z.literal('')]).optional().transform((v) => (v ? v : undefined)),
  reference: z.string().trim().max(120).optional().transform((v) => v || undefined),
});

router.get(
  '/',
  validateQuery(listQuerySchema.extend({
    category: z.string().optional(),
    supplierId: z.string().uuid().optional(),
  })),
  asyncHandler(async (req, res) => {
    const q = getQuery<ListQuery & { category?: string; supplierId?: string }>(req);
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
  documentUpload.single('attachment'),
  asyncHandler(async (req, res) => {
    const input = expenseSchema.parse(req.body) as unknown as ExpenseInput;
    const attachmentPath = req.file ? await storeUpload(req.file) : null;
    const expense = await createExpense(input, attachmentPath);
    recordAudit({ action: 'CREATE', entity: 'Expense', entityId: expense.id, summary: `Recorded expense ${expense.category} of ${Number(expense.amount)}`, req });
    res.status(201).json(expense);
  }),
);

router.put(
  '/:id',
  documentUpload.single('attachment'),
  asyncHandler(async (req, res) => {
    const input = expenseSchema.parse(req.body) as unknown as ExpenseInput;
    const attachmentPath = req.file ? await storeUpload(req.file) : null;
    const expense = await updateExpense(req.params.id, input, attachmentPath);
    recordAudit({ action: 'UPDATE', entity: 'Expense', entityId: expense.id, summary: `Updated expense ${expense.category}`, req });
    res.json(expense);
  }),
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    await remove(req.params.id);
    recordAudit({ action: 'DELETE', entity: 'Expense', entityId: req.params.id, summary: 'Deleted expense', req });
    res.json({ deleted: true });
  }),
);

router.get(
  '/:id/attachment',
  asyncHandler(async (req, res) => {
    const expense = await getById(req.params.id);
    if (!expense.attachmentPath) throw notFound('Attachment');
    let file: Buffer;
    try {
      file = await readUpload(expense.attachmentPath);
    } catch {
      throw notFound('Attachment file');
    }
    res.setHeader('Content-Type', contentTypeForKey(expense.attachmentPath));
    res.setHeader('Content-Disposition', `inline; filename="expense-bill${path.extname(expense.attachmentPath) || ''}"`);
    res.send(file);
  }),
);

// Guard: never let an unmatched verb silently fall through to a wrong route.
router.use(asyncHandler(async () => { throw notFound('Expense'); }));

export default router;
