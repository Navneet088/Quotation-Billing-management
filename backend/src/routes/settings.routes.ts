import { Router } from 'express';
import { z } from 'zod';
import { DocType } from '@prisma/client';
import { asyncHandler, notFound } from '../utils/http';
import { validateBody } from '../middleware/validate';
import { getSettings, publicSettings, updateSettings } from '../services/settings.service';
import { sendTestEmail } from '../services/email.service';
import { recordAudit } from '../services/audit.service';

const router = Router();

const prefixesSchema = z.object(
  Object.fromEntries(
    Object.values(DocType).map((d) => [d, z.string().trim().max(10).optional()]),
  ) as Record<string, z.ZodOptional<z.ZodString>>,
);

const settingsSchema = z.object({
  currency: z.string().trim().min(1).max(8).optional(),
  gstEnabled: z.boolean().optional(),
  theme: z.enum(['light', 'dark']).optional(),
  decimalPrecision: z.number().int().min(0).max(6).optional(),
  invoiceFooter: z.string().trim().max(500).nullable().optional(),
  useFinancialYear: z.boolean().optional(),
  fyStartMonth: z.number().int().min(1).max(12).optional(),
  prefixes: prefixesSchema.optional(),
  autoBackup: z.boolean().optional(),
  backupFrequency: z.enum(['DAILY', 'WEEKLY', 'MONTHLY']).nullable().optional(),
  // null clears the saved key; omitted leaves it untouched.
  aiApiKey: z.string().trim().max(500).nullable().optional(),
  aiBaseUrl: z.string().trim().url('Enter a valid base URL').max(300).nullable().optional(),
  aiModel: z.string().trim().max(120).nullable().optional(),
  aiLanguage: z.enum(['EN', 'HINGLISH']).optional(),
  smtpHost: z.string().trim().max(255).nullable().optional(),
  smtpPort: z.coerce.number().int().min(1).max(65535).nullable().optional(),
  smtpSecure: z.boolean().optional(),
  smtpUser: z.string().trim().max(255).nullable().optional(),
  // null clears the saved password; omitted leaves it untouched.
  smtpPass: z.string().trim().max(500).nullable().optional(),
  smtpFromName: z.string().trim().max(120).nullable().optional(),
  smtpFromEmail: z.union([z.string().trim().email('Enter a valid from address'), z.literal(''), z.null()]).optional(),
});

router.get(
  '/',
  asyncHandler(async (_req, res) => {
    res.json(publicSettings(await getSettings()));
  }),
);

router.put(
  '/',
  validateBody(settingsSchema),
  asyncHandler(async (req, res) => {
    const input = req.body;
    await updateSettings(input as never);
    const saved = await getSettings();
    recordAudit({ action: 'UPDATE', entity: 'AppSettings', entityId: saved.id, summary: 'Updated app settings', req });
    res.json(publicSettings(saved));
  }),
);

router.post(
  '/test-email',
  validateBody(z.object({ to: z.string().trim().email('Enter a valid email address') })),
  asyncHandler(async (req, res) => {
    const result = await sendTestEmail(req.body.to);
    res.json(result);
  }),
);

// Guard: never let an unmatched verb silently fall through to a wrong route.
router.use(asyncHandler(async () => { throw notFound('Setting'); }));

export default router;
