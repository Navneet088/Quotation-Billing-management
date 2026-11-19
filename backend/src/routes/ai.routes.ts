import { Router } from 'express';
import { z } from 'zod';
import rateLimit from 'express-rate-limit';
import { asyncHandler, notFound } from '../utils/http';
import { getQuery, validateBody, validateQuery } from '../middleware/validate';
import {
  describeAiConfig,
  generateReminderDrafts,
  generateReportSummary,
  getAiConfig,
  testAiConnection,
} from '../services/ai.service';

const router = Router();

// AI calls can cost real money, so keep a dedicated ceiling on top of the
// global API limiter. Template mode is cheap but shares the same budget.
const aiLimiter = rateLimit({ windowMs: 10 * 60 * 1000, limit: 60, standardHeaders: true, legacyHeaders: false });
router.use(aiLimiter);

const languageEnum = z.enum(['EN', 'HINGLISH']);

const remindersSchema = z.object({
  invoiceIds: z.array(z.string().uuid()).max(20).optional(),
  language: languageEnum.optional(),
  limit: z.coerce.number().int().min(1).max(20).optional(),
});

const summaryQuerySchema = z.object({
  kind: z.enum(['sales', 'gst', 'expenses']),
  from: z.string().trim().optional(),
  to: z.string().trim().optional(),
  language: languageEnum.optional(),
});

type SummaryQuery = z.infer<typeof summaryQuerySchema>;

router.get(
  '/status',
  asyncHandler(async (_req, res) => {
    res.json(await describeAiConfig(await getAiConfig()));
  }),
);

router.post(
  '/reminders',
  validateBody(remindersSchema),
  asyncHandler(async (req, res) => {
    res.json(await generateReminderDrafts(req.body as z.infer<typeof remindersSchema>));
  }),
);

/** GET so the Reports page can cache summaries with React Query. */
router.get(
  '/report-summary',
  validateQuery(summaryQuerySchema),
  asyncHandler(async (req, res) => {
    const { kind, from, to, language } = getQuery<SummaryQuery>(req);
    res.json(await generateReportSummary({ kind, from, to, language }));
  }),
);

router.post(
  '/test',
  asyncHandler(async (_req, res) => {
    // Always 200 so the client can show the provider's own message.
    res.json(await testAiConnection());
  }),
);

router.use(asyncHandler(async () => { throw notFound('AI endpoint'); }));

export default router;
