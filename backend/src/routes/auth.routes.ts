import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { env } from '../config/env';
import { asyncHandler, HttpError } from '../utils/http';
import { validateBody } from '../middleware/validate';

const router = Router();

const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false });

router.get('/status', (_req, res) => res.json({ authEnabled: env.AUTH_ENABLED }));

router.post(
  '/login',
  loginLimiter,
  validateBody(z.object({ email: z.string().email(), password: z.string().min(1) })),
  asyncHandler(async (req, res) => {
    if (!env.AUTH_ENABLED) return res.json({ token: null, authEnabled: false });
    const { email, password } = req.body as { email: string; password: string };
    const ok =
      !!env.OWNER_EMAIL &&
      !!env.OWNER_PASSWORD_HASH &&
      email.toLowerCase() === env.OWNER_EMAIL.toLowerCase() &&
      (await bcrypt.compare(password, env.OWNER_PASSWORD_HASH));
    if (!ok) throw new HttpError(401, 'Invalid credentials');
    const token = jwt.sign({ sub: 'owner' }, env.JWT_SECRET, { expiresIn: env.JWT_EXPIRES_IN } as jwt.SignOptions);
    res.json({ token, authEnabled: true });
  }),
);

export default router;
