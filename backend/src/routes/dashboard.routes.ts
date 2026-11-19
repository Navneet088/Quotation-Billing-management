import { Router } from 'express';
import { asyncHandler } from '../utils/http';
import { getDashboard } from '../services/dashboard.service';

const router = Router();

router.get(
  '/',
  asyncHandler(async (_req, res) => {
    res.json(await getDashboard());
  }),
);

export default router;
