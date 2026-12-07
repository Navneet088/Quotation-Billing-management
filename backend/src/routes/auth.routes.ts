import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { env } from '../config/env';
import { asyncHandler } from '../utils/http';
import { validateBody } from '../middleware/validate';
import { requireAuth } from '../middleware/auth';
import {
  clearCsrfCookie, clearSessionCookie, ensureCsrfCookie, requireCsrf, setSessionCookie,
} from '../utils/cookies';
import {
  deactivateAccount, exportAccount, getMe, login, logout, register, requestPasswordReset,
  resendVerification, resetPassword, updateAccount, verifyEmail, verifyMobile,
} from '../services/auth.service';

const router = Router();

// Tight enough to make guessing impractical, generous enough for local tooling
// that shares an IP during development.
const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false });
const registerLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false });
const resetLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false });
const verifyLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false });

router.get('/status', (_req, res) => res.json({
  authEnabled: env.AUTH_ENABLED,
  registrationEnabled: true,
  version: 2,
}));

/**
 * Issues a CSRF token for the current browser. The SPA normally receives one
 * with login or its first authenticated GET; this endpoint covers edge cases.
 */
router.get('/csrf', (req, res) => {
  const token = ensureCsrfCookie(req, res);
  res.json({ csrfToken: token });
});

router.post(
  '/register',
  registerLimiter,
  validateBody(z.object({
    fullName: z.string().trim().min(2, 'Full name is required').max(120),
    email: z.string().trim().email('Enter a valid email address'),
    mobile: z.string().trim().regex(/^[0-9+\-\s]{10,15}$/, 'Enter a valid mobile number'),
    password: z.string().min(8, 'Password must be at least 8 characters'),
    confirmPassword: z.string().min(1),
    termsAccepted: z.literal(true, { errorMap: () => ({ message: 'Please accept the Terms & Conditions' }) }),
    language: z.enum(['EN', 'HI']).optional(),
  }).refine((v) => v.password === v.confirmPassword, { message: 'Passwords do not match', path: ['confirmPassword'] })),
  asyncHandler(async (req, res) => {
    const result = await register(req.body);
    if (result.token) {
      setSessionCookie(res, result.token);
      ensureCsrfCookie(req, res);
    }
    res.status(201).json(result);
  }),
);

router.post(
  '/login',
  loginLimiter,
  validateBody(z.object({ email: z.string().email(), password: z.string().min(1) })),
  asyncHandler(async (req, res) => {
    const { email, password } = req.body as { email: string; password: string };
    const result = await login(email, password);
    if (result.token) {
      setSessionCookie(res, result.token);
      ensureCsrfCookie(req, res);
    }
    res.json(result);
  }),
);

router.get('/me', requireAuth, asyncHandler(async (req, res) => {
  res.json(await getMe(req.auth!.userId));
}));

router.put(
  '/account',
  requireAuth,
  requireCsrf,
  validateBody(z.object({
    fullName: z.string().trim().min(2).max(120).optional(),
    email: z.string().trim().email().optional(),
    mobile: z.string().trim().max(20).optional(),
    language: z.enum(['EN', 'HI']).optional(),
    currentPassword: z.string().optional(),
    newPassword: z.string().min(8, 'New password must be at least 8 characters').optional(),
  })),
  asyncHandler(async (req, res) => {
    res.json(await updateAccount(req.auth!.userId, req.body));
  }),
);

router.post('/logout', requireAuth, requireCsrf, asyncHandler(async (req, res) => {
  const result = await logout(req.auth!.userId);
  clearSessionCookie(res);
  clearCsrfCookie(res);
  res.json(result);
}));

/** One-click JSON export of the owner's complete workspace. */
router.get('/export', requireAuth, asyncHandler(async (req, res) => {
  const payload = await exportAccount(req.auth!.userId);
  res.setHeader('Content-Disposition', `attachment; filename="quotebill-export-${new Date().toISOString().slice(0, 10)}.json"`);
  res.json(payload);
}));

/** Permanently closes the login while retaining documents for legal records. */
router.post(
  '/deactivate',
  requireAuth,
  requireCsrf,
  validateBody(z.object({
    password: z.string().min(1),
    confirmation: z.string(),
  })),
  asyncHandler(async (req, res) => {
    const result = await deactivateAccount(req.auth!.userId, req.body.password, req.body.confirmation);
    clearSessionCookie(res);
    clearCsrfCookie(res);
    res.json(result);
  }),
);

router.post(
  '/verify-email',
  verifyLimiter,
  validateBody(z.object({ token: z.string().min(10) })),
  asyncHandler(async (req, res) => {
    res.json(await verifyEmail(req.body.token));
  }),
);

router.post(
  '/verify-mobile',
  verifyLimiter,
  validateBody(z.object({ email: z.string().email(), code: z.string().trim().min(4).max(8) })),
  asyncHandler(async (req, res) => {
    res.json(await verifyMobile(req.body.email, req.body.code));
  }),
);

router.post(
  '/resend-verification',
  resetLimiter,
  validateBody(z.object({ email: z.string().email() })),
  asyncHandler(async (req, res) => {
    res.json(await resendVerification(req.body.email));
  }),
);

router.post(
  '/forgot-password',
  resetLimiter,
  validateBody(z.object({ email: z.string().email() })),
  asyncHandler(async (req, res) => {
    res.json(await requestPasswordReset(req.body.email));
  }),
);

router.post(
  '/reset-password',
  resetLimiter,
  validateBody(z.object({ token: z.string().min(10), password: z.string().min(8, 'Password must be at least 8 characters') })),
  asyncHandler(async (req, res) => {
    res.json(await resetPassword(req.body.token, req.body.password));
  }),
);

export default router;
