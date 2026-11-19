import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { asyncHandler, notFound } from '../utils/http';
import { validateBody, validateQuery, getQuery } from '../middleware/validate';
import { listQuerySchema, paginated, ListQuery } from '../utils/pagination';
import { recordAudit } from '../services/audit.service';

const router = Router();

router.get(
  '/unread-count',
  asyncHandler(async (_req, res) => {
    res.json({ count: await prisma.notification.count({ where: { readAt: null } }) });
  }),
);

router.get(
  '/',
  validateQuery(listQuerySchema.extend({ unread: z.enum(['true', 'false']).optional() })),
  asyncHandler(async (req, res) => {
    const q = getQuery<ListQuery & { unread?: string }>(req);
    const where = { ...(q.unread === 'true' ? { readAt: null } : {}) };
    const [items, total] = await Promise.all([
      prisma.notification.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (q.page - 1) * q.limit, take: q.limit }),
      prisma.notification.count({ where }),
    ]);
    res.json(paginated(items, total, q));
  }),
);

router.patch(
  '/:id/read',
  asyncHandler(async (req, res) => {
    const existing = await prisma.notification.findUnique({ where: { id: req.params.id } });
    if (!existing) throw notFound('Notification');
    const n = await prisma.notification.update({ where: { id: existing.id }, data: { readAt: new Date() } });
    res.json(n);
  }),
);

router.patch(
  '/read-all',
  asyncHandler(async (req, res) => {
    const r = await prisma.notification.updateMany({ where: { readAt: null }, data: { readAt: new Date() } });
    recordAudit({ action: 'UPDATE', entity: 'Notification', summary: `Marked ${r.count} notifications as read`, req });
    res.json({ updated: r.count });
  }),
);

export default router;
