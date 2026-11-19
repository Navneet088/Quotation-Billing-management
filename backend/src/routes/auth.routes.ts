import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { env } from '../config/env';
import { asyncHandler, HttpError } from '../utils/http';
import { validateBody } from '../middleware/validate';
import { verifyOwnerCredentials } from '../services/owner.service';

const router = Router();

// Single-owner app: the legitimate user may retry a few times in a row (and
// local tooling shares the IP), so keep the limit generous but still tight
// enough to make password guessing impractical (20 tries / 15 min / IP).
const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false });

router.get('/status', (_req, res) => res.json({ authEnabled: env.AUTH_ENABLED }));

router.post(
  '/login',
  loginLimiter,
  validateBody(z.object({ email: z.string().email(), password: z.string().min(1) })),
  asyncHandler(async (req, res) => {
    if (!env.AUTH_ENABLED) return res.json({ token: null, authEnabled: false });
    const { email, password } = req.body as { email: string; password: string };
    const ok = await verifyOwnerCredentials(email, password);
    if (!ok) throw new HttpError(401, 'Invalid credentials');
    const token = jwt.sign({ sub: 'owner' }, env.JWT_SECRET, { expiresIn: env.JWT_EXPIRES_IN } as jwt.SignOptions);
    res.json({ token, authEnabled: true });
  }),
);

export default router;
