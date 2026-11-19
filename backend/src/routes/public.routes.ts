import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../utils/http';
import { validateBody, validateParams } from '../middleware/validate';
import { getPublicByToken, respondByToken } from '../services/quotation.service';
import { recordAudit } from '../services/audit.service';

const router = Router();

const tokenSchema = z.object({ token: z.string().uuid() });

/**
 * Public, token-gated quotation endpoints (no auth) — the customer-facing
 * share link resolves to /public/quotations/<token>. Responses are audited
 * with the token as the entity id because no user session exists.
 */
router.get(
  '/:token',
  validateParams(tokenSchema),
  asyncHandler(async (req, res) => {
    res.json(await getPublicByToken(req.params.token));
  }),
);

router.post(
  '/:token/respond',
  validateParams(tokenSchema),
  validateBody(z.object({ action: z.enum(['ACCEPT', 'REJECT']) })),
  asyncHandler(async (req, res) => {
    const quotation = await respondByToken(req.params.token, req.body.action);
    recordAudit({
      action: 'PUBLIC_RESPONSE',
      entity: 'Quotation',
      entityId: quotation.id,
      summary: `Customer responded ${req.body.action} via public link`,
      req,
    });
    res.json(quotation);
  }),
);

export default router;
