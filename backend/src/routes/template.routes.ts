import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler, notFound } from '../utils/http';
import { validateBody } from '../middleware/validate';
import { optionalText } from '../utils/validators';
import {
  archiveTemplate, createTemplate, getTemplate, listTemplates, setDefaultTemplate, updateTemplate,
} from '../services/template.service';
import { recordAudit } from '../services/audit.service';
import { updateProfile } from '../services/company.service';
import { businessId } from '../middleware/auth';

const router = Router();

const baseSchema = {
  name: z.string().trim().min(1, 'Template name is required').max(120),
  description: optionalText,
  baseTemplate: z.enum(['classic', 'modern', 'minimal']).default('classic'),
  brandColor: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/, 'Use a hex colour like #2163D9').optional(),
  logoPosition: z.enum(['left', 'center', 'right']).optional(),
  showGst: z.coerce.boolean().optional(),
  showBank: z.coerce.boolean().optional(),
  showSignature: z.coerce.boolean().optional(),
  showStamp: z.coerce.boolean().optional(),
  showDescriptions: z.coerce.boolean().optional(),
  showQr: z.coerce.boolean().optional(),
  showWatermark: z.coerce.boolean().optional(),
  watermarkText: optionalText,
  footerText: optionalText,
  isActive: z.coerce.boolean().optional(),
};

const createSchema = z.object(baseSchema);
const updateSchema = z.object(baseSchema).partial().extend({ name: z.string().trim().min(1).max(120).optional() });

router.get(
  '/',
  asyncHandler(async (req, res) => {
    res.json(await listTemplates(businessId(req)));
  }),
);

router.post(
  '/',
  validateBody(createSchema),
  asyncHandler(async (req, res) => {
    const template = await createTemplate(req.body, businessId(req));
    recordAudit({ action: 'CREATE', entity: 'QuotationTemplate', entityId: template.id, summary: `Created PDF template ${template.name}`, req });
    res.status(201).json(template);
  }),
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    res.json(await getTemplate(req.params.id, businessId(req)));
  }),
);

router.put(
  '/:id',
  validateBody(updateSchema),
  asyncHandler(async (req, res) => {
    const template = await updateTemplate(req.params.id, req.body, businessId(req));
    recordAudit({ action: 'UPDATE', entity: 'QuotationTemplate', entityId: template.id, summary: `Updated PDF template ${template.name}`, req });
    res.json(template);
  }),
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const template = await archiveTemplate(req.params.id, businessId(req));
    recordAudit({ action: 'DELETE', entity: 'QuotationTemplate', entityId: template.id, summary: `Archived PDF template ${template.name}`, req });
    res.json({ archived: true });
  }),
);

router.post(
  '/:id/default',
  asyncHandler(async (req, res) => {
    const template = await setDefaultTemplate(req.params.id, businessId(req));
    // New quotations inherit the company default, so keep both in sync.
    await updateProfile(businessId(req), { defaultTemplate: template.id });
    recordAudit({ action: 'UPDATE', entity: 'QuotationTemplate', entityId: template.id, summary: `Set PDF template ${template.name} as default`, req });
    res.json(template);
  }),
);

// Guard: never let an unmatched verb silently fall through to a wrong route.
router.use(asyncHandler(async () => { throw notFound('Template'); }));

export default router;
