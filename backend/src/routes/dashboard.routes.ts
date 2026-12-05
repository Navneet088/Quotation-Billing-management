import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../utils/http';
import { validateQuery, getQuery } from '../middleware/validate';
import { getDashboard } from '../services/dashboard.service';
import { businessId } from '../middleware/auth';

const router = Router();

const rangeSchema = z.object({
  from: z.string().optional(),
  to: z.string().optional(),
});

router.get(
  '/',
  validateQuery(rangeSchema),
  asyncHandler(async (req, res) => {
    const q = getQuery<{ from?: string; to?: string }>(req);
    res.json(await getDashboard(businessId(req), q));
  }),
);

export default router;
