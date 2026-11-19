import { Router } from 'express';
import { z } from 'zod';
import { prisma, runTransaction } from '../config/prisma';
import { asyncHandler, HttpError, notFound } from '../utils/http';
import { validateBody, validateQuery, getQuery } from '../middleware/validate';
import { listQuerySchema, paginated, ListQuery } from '../utils/pagination';
import { money, optionalGstin, optionalText } from '../utils/validators';
import { categories, list, resolveCategory } from '../services/product.service';
import { imageUpload } from '../config/upload';
import { deleteUpload, storeUpload } from '../services/storage.service';
import { recordAudit } from '../services/audit.service';

const router = Router();

const UNIT_OPTIONS = [
  'NOS', 'PCS', 'KG', 'G', 'LTR', 'MTR', 'FT', 'SQF', 'BOX', 'SET',
  'BAG', 'BTL', 'DOZ', 'ROL', 'MTS', 'HRS', 'DAY', 'JOB',
];

const baseSchema = {
  name: z.string().trim().min(1, 'Product name is required').max(200),
  sku: optionalText,
  categoryName: optionalText,
  unit: z.string().trim().min(1).default('NOS'),
  hsnSac: optionalText,
  gstRate: z.coerce.number().min(0).max(100),
  purchasePrice: money.default(0),
  sellingPrice: money.default(0),
  description: optionalText,
  isService: z.coerce.boolean().default(false),
};

const createSchema = z.object(baseSchema);
const updateSchema = z.object({ ...baseSchema });

router.get(
  '/categories',
  asyncHandler(async (_req, res) => {
    res.json(await categories());
  }),
);

router.get(
  '/',
  validateQuery(listQuerySchema.extend({ category: z.string().trim().optional(), type: z.enum(['PRODUCT', 'SERVICE']).optional() })),
  asyncHandler(async (req, res) => {
    const q = getQuery<ListQuery & { category?: string; type?: 'PRODUCT' | 'SERVICE' }>(req);
    const { items, total } = await list(q);
    res.json(paginated(items, total, q));
  }),
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const product = await prisma.product.findFirst({ where: { id: req.params.id, deletedAt: null }, include: { category: true } });
    if (!product) throw notFound('Product');
    res.json(product);
  }),
);

router.post(
  '/',
  validateBody(createSchema),
  asyncHandler(async (req, res) => {
    const { categoryName, ...data } = req.body;
    const categoryId = await resolveCategory(categoryName);
    const product = await prisma.product.create({ data: { ...data, categoryId } });
    recordAudit({ action: 'CREATE', entity: 'Product', entityId: product.id, summary: `Created product ${product.name}`, req });
    res.status(201).json(product);
  }),
);

router.post(
  '/bulk',
  validateBody(z.object({ products: z.array(createSchema).min(1).max(500) })),
  asyncHandler(async (req, res) => {
    const created = await runTransaction(async (tx) => {
      const out = [];
      for (const { categoryName, ...data } of req.body.products) {
        const categoryId = await resolveCategory(categoryName);
        out.push(await tx.product.create({ data: { ...data, categoryId } }));
      }
      return out;
    });
    recordAudit({ action: 'CREATE', entity: 'Product', summary: `Bulk created ${created.length} products`, req });
    res.status(201).json({ created: created.length });
  }),
);

router.post(
  '/:id/duplicate',
  asyncHandler(async (req, res) => {
    const source = await prisma.product.findFirst({ where: { id: req.params.id, deletedAt: null } });
    if (!source) throw notFound('Product');
    const { id: _id, createdAt: _c, updatedAt: _u, ...data } = source;
    const duplicate = await prisma.product.create({
      data: { ...data, name: `${source.name} (Copy)`, sku: null },
    });
    recordAudit({ action: 'DUPLICATE', entity: 'Product', entityId: duplicate.id, summary: `Duplicated product ${source.name}`, req });
    res.status(201).json(duplicate);
  }),
);

router.put(
  '/:id',
  validateBody(updateSchema),
  asyncHandler(async (req, res) => {
    const existing = await prisma.product.findFirst({ where: { id: req.params.id, deletedAt: null } });
    if (!existing) throw notFound('Product');
    const { categoryName, ...data } = req.body;
    const categoryId = await resolveCategory(categoryName);
    const product = await prisma.product.update({ where: { id: existing.id }, data: { ...data, categoryId }, include: { category: true } });
    recordAudit({ action: 'UPDATE', entity: 'Product', entityId: product.id, summary: `Updated product ${product.name}`, req });
    res.json(product);
  }),
);

router.post(
  '/:id/image',
  imageUpload.single('image'),
  asyncHandler(async (req, res) => {
    const existing = await prisma.product.findFirst({ where: { id: req.params.id, deletedAt: null } });
    if (!existing) throw notFound('Product');
    if (!req.file) throw new HttpError(400, "Missing 'image' file");
    const imagePath = await storeUpload(req.file);
    const product = await prisma.product.update({ where: { id: existing.id }, data: { imagePath } });
    if (existing.imagePath) await deleteUpload(existing.imagePath);
    recordAudit({ action: 'UPDATE', entity: 'Product', entityId: product.id, summary: `Uploaded image for ${product.name}`, req });
    res.json({ imagePath: product.imagePath });
  }),
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const existing = await prisma.product.findFirst({
      where: { id: req.params.id, deletedAt: null },
      include: { _count: { select: { quotationItems: true, invoiceItems: true, poItems: true, proformaItems: true } } },
    });
    if (!existing) throw notFound('Product');

    const used =
      existing._count.quotationItems + existing._count.invoiceItems + existing._count.poItems + existing._count.proformaItems > 0;
    if (used) {
      await prisma.product.update({ where: { id: existing.id }, data: { deletedAt: new Date() } });
      recordAudit({ action: 'DELETE', entity: 'Product', entityId: existing.id, summary: `Archived product ${existing.name} (used in documents)`, req });
      return res.json({ archived: true });
    }
    await prisma.product.delete({ where: { id: existing.id } });
    recordAudit({ action: 'DELETE', entity: 'Product', entityId: existing.id, summary: `Deleted product ${existing.name}`, req });
    res.json({ deleted: true });
  }),
);

export { UNIT_OPTIONS };
export default router;
