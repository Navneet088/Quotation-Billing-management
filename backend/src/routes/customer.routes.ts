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
import { list, getById } from '../services/customer.service';
import { recordAudit } from '../services/audit.service';
import { notify } from '../services/notification.service';
import { businessId } from '../middleware/auth';

const router = Router();

const baseSchema = {
  name: z.string().trim().min(1, 'Customer name is required').max(160),
  contactPerson: optionalText,
  mobile: optionalMobile,
  alternateMobile: optionalMobile,
  email: optionalEmail,
  gstRegistered: z.enum(['YES', 'NO', 'UNKNOWN']).default('UNKNOWN'),
  gstin: optionalGstin,
  customerType: z.enum(['B2B', 'B2C', 'EXPORT', 'OTHER']).default('B2C'),
  billingAddress: optionalText,
  shippingAddress: optionalText,
  country: optionalText,
  state: optionalText,
  stateCode: optionalStateCode,
  city: optionalText,
  pincode: optionalPincode,
  notes: optionalText,
  openingBalance: z.coerce.number().default(0),
};

const createSchema = z.object(baseSchema).superRefine((value, ctx) => {
  if (!value.mobile && !value.email) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['mobile'], message: 'Provide a mobile number or email' });
  }
  if (value.gstRegistered === 'YES' && !value.gstin) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['gstin'], message: 'GSTIN is required for a GST-registered customer' });
  }
});
const updateSchema = z.object({ ...baseSchema }).superRefine((value, ctx) => {
  if (!value.mobile && !value.email) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['mobile'], message: 'Provide a mobile number or email' });
  }
  if (value.gstRegistered === 'YES' && !value.gstin) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['gstin'], message: 'GSTIN is required for a GST-registered customer' });
  }
});

router.get(
  '/',
  validateQuery(listQuerySchema),
  asyncHandler(async (req, res) => {
    const q = getQuery<ListQuery>(req);
    const items = await list(q, businessId(req));
    const total = await prisma.customer.count({ where: { businessId: businessId(req), deletedAt: null } });
    res.json(paginated(items, total, q));
  }),
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const customer = await getById(req.params.id, businessId(req));
    if (!customer) throw new HttpError(404, 'Customer not found');
    res.json(customer);
  }),
);

router.post(
  '/',
  validateBody(createSchema),
  asyncHandler(async (req, res) => {
    const { openingBalance, country, ...data } = req.body;
    const customer = await prisma.customer.create({
      data: { ...data, businessId: businessId(req), country: country || 'India', openingBalance },
    });
    recordAudit({ action: 'CREATE', entity: 'Customer', entityId: customer.id, summary: `Created customer ${customer.name}`, req });
    await notify({ title: `Customer added: ${customer.name}`, message: 'New client is ready for quotations.', type: 'SYSTEM', req });
    res.status(201).json(customer);
  }),
);

router.put(
  '/:id',
  validateBody(updateSchema),
  asyncHandler(async (req, res) => {
    const existing = await prisma.customer.findFirst({ where: { id: req.params.id, businessId: businessId(req), deletedAt: null } });
    if (!existing) throw new HttpError(404, 'Customer not found');
    const { openingBalance, country, ...data } = req.body;
    const customer = await prisma.customer.update({
      where: { id: existing.id },
      data: { ...data, ...(country ? { country } : {}), openingBalance },
    });
    recordAudit({ action: 'UPDATE', entity: 'Customer', entityId: customer.id, summary: `Updated customer ${customer.name}`, req });
    await notify({ title: `Customer updated: ${customer.name}`, type: 'SYSTEM', req });
    res.json(customer);
  }),
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const existing = await prisma.customer.findFirst({
      where: { id: req.params.id, businessId: businessId(req), deletedAt: null },
      include: { _count: { select: { invoices: true, quotations: true, receipts: true } } },
    });
    if (!existing) throw new HttpError(404, 'Customer not found');

    const hasDocuments =
      existing._count.invoices > 0 || existing._count.quotations > 0 || existing._count.receipts > 0;
    if (hasDocuments) {
      // Soft delete keeps referential history intact; the customer is hidden from lists.
      await prisma.customer.update({ where: { id: existing.id }, data: { deletedAt: new Date() } });
      recordAudit({ action: 'DELETE', entity: 'Customer', entityId: existing.id, summary: `Archived customer ${existing.name} (has documents)`, req });
      await notify({ title: `Customer archived: ${existing.name}`, message: 'Existing documents keep their history.', type: 'SYSTEM', req });
      return res.json({ archived: true });
    }
    await prisma.customer.delete({ where: { id: existing.id } });
    recordAudit({ action: 'DELETE', entity: 'Customer', entityId: existing.id, summary: `Deleted customer ${existing.name}`, req });
    await notify({ title: `Customer deleted: ${existing.name}`, type: 'SYSTEM', req });
    res.json({ deleted: true });
  }),
);

export default router;
