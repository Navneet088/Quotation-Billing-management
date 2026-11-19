import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { asyncHandler, HttpError } from '../utils/http';
import { validateBody, validateQuery, getQuery } from '../middleware/validate';
import { listQuerySchema, paginated, ListQuery } from '../utils/pagination';
import {
  optionalEmail,
  optionalGstin,
  optionalMobile,
  optionalPincode,
  optionalStateCode,
  optionalText,
} from '../utils/validators';
import { list, getById } from '../services/supplier.service';
import { recordAudit } from '../services/audit.service';

const router = Router();

const baseSchema = {
  name: z.string().trim().min(1, 'Supplier name is required').max(160),
  contactPerson: optionalText,
  mobile: optionalMobile,
  email: optionalEmail,
  gstin: optionalGstin,
  address: optionalText,
  state: optionalText,
  stateCode: optionalStateCode,
  city: optionalText,
  pincode: optionalPincode,
  notes: optionalText,
  openingBalance: z.coerce.number().default(0),
};

const createSchema = z.object(baseSchema);
const updateSchema = z.object({ ...baseSchema });

router.get(
  '/',
  validateQuery(listQuerySchema),
  asyncHandler(async (req, res) => {
    const q = getQuery<ListQuery>(req);
    const [items, total] = await Promise.all([list(q), prisma.supplier.count({ where: { deletedAt: null } })]);
    res.json(paginated(items, total, q));
  }),
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const supplier = await getById(req.params.id);
    if (!supplier) throw new HttpError(404, 'Supplier not found');
    res.json(supplier);
  }),
);

router.post(
  '/',
  validateBody(createSchema),
  asyncHandler(async (req, res) => {
    const supplier = await prisma.supplier.create({ data: req.body });
    recordAudit({ action: 'CREATE', entity: 'Supplier', entityId: supplier.id, summary: `Created supplier ${supplier.name}`, req });
    res.status(201).json(supplier);
  }),
);

router.put(
  '/:id',
  validateBody(updateSchema),
  asyncHandler(async (req, res) => {
    const existing = await prisma.supplier.findFirst({ where: { id: req.params.id, deletedAt: null } });
    if (!existing) throw new HttpError(404, 'Supplier not found');
    const supplier = await prisma.supplier.update({ where: { id: existing.id }, data: req.body });
    recordAudit({ action: 'UPDATE', entity: 'Supplier', entityId: supplier.id, summary: `Updated supplier ${supplier.name}`, req });
    res.json(supplier);
  }),
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const existing = await prisma.supplier.findFirst({
      where: { id: req.params.id, deletedAt: null },
      include: { _count: { select: { purchaseOrders: true, debitNotes: true, expenses: true } } },
    });
    if (!existing) throw new HttpError(404, 'Supplier not found');

    const hasDocuments =
      existing._count.purchaseOrders > 0 || existing._count.debitNotes > 0 || existing._count.expenses > 0;
    if (hasDocuments) {
      await prisma.supplier.update({ where: { id: existing.id }, data: { deletedAt: new Date() } });
      recordAudit({ action: 'DELETE', entity: 'Supplier', entityId: existing.id, summary: `Archived supplier ${existing.name} (has documents)`, req });
      return res.json({ archived: true });
    }
    await prisma.supplier.delete({ where: { id: existing.id } });
    recordAudit({ action: 'DELETE', entity: 'Supplier', entityId: existing.id, summary: `Deleted supplier ${existing.name}`, req });
    res.json({ deleted: true });
  }),
);

export default router;
