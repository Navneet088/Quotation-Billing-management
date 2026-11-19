import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler, notFound } from '../utils/http';
import { validateQuery, getQuery } from '../middleware/validate';
import { globalSearch } from '../services/search.service';

const router = Router();

const searchQuerySchema = z.object({
  q: z.string().trim().max(120).default(''),
});

router.get(
  '/',
  validateQuery(searchQuerySchema),
  asyncHandler(async (req, res) => {
    const { q } = getQuery<{ q: string }>(req);
    res.json(await globalSearch(q));
  }),
);

// Guard: never let an unmatched verb silently fall through to a wrong route.
router.use(asyncHandler(async () => { throw notFound('Search route'); }));

export default router;
