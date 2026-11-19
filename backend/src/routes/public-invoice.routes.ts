import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../utils/http';
import { validateParams } from '../middleware/validate';
import { getPublicByToken } from '../services/invoice.service';
import { recordAudit } from '../services/audit.service';

const router = Router();

const tokenSchema = z.object({ token: z.string().uuid() });

/**
 * Public, token-gated invoice endpoint (no auth) — the customer-facing share
 * link resolves to /public/invoices/<token>. Read-only by design.
 */
router.get(
  '/:token',
  validateParams(tokenSchema),
  asyncHandler(async (req, res) => {
    const invoice = await getPublicByToken(req.params.token);
    recordAudit({
      action: 'PUBLIC_VIEW',
      entity: 'Invoice',
      entityId: invoice.id,
      summary: `Invoice ${invoice.number} viewed via public link`,
      req,
    });
    res.json(invoice);
  }),
);

export default router;
