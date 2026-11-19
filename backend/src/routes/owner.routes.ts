import { Router } from 'express';
import { asyncHandler } from '../utils/http';
import { validateBody } from '../middleware/validate';
import { z } from 'zod';
import {
  changeOwnerEmail,
  changeOwnerPassword,
  getOwnerProfile,
} from '../services/owner.service';
import { recordAudit } from '../services/audit.service';

const router = Router();

/** Current owner login email (never the hash). */
router.get(
  '/profile',
  asyncHandler(async (_req, res) => {
    res.json(await getOwnerProfile());
  }),
);

router.post(
  '/change-password',
  validateBody(z.object({ currentPassword: z.string().min(1), newPassword: z.string().min(8) })),
  asyncHandler(async (req, res) => {
    const { currentPassword, newPassword } = req.body as { currentPassword: string; newPassword: string };
    await changeOwnerPassword(currentPassword, newPassword);
    recordAudit({ action: 'UPDATE', entity: 'Owner', summary: 'Owner password changed from Settings', req });
    res.json({ changed: true });
  }),
);

router.post(
  '/change-email',
  validateBody(z.object({ currentPassword: z.string().min(1), newEmail: z.string().email() })),
  asyncHandler(async (req, res) => {
    const { currentPassword, newEmail } = req.body as { currentPassword: string; newEmail: string };
    const result = await changeOwnerEmail(currentPassword, newEmail);
    recordAudit({ action: 'UPDATE', entity: 'Owner', summary: `Owner login email changed to ${result.email}`, req });
    res.json(result);
  }),
);

export default router;
