import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { prisma } from '../config/prisma';
import { ensureDefaultAuth } from '../services/auth.service';
import { DEFAULT_BUSINESS_ID, DEFAULT_USER_ID, tenantStore, type TenantContext } from '../config/tenant';
import { ensureCsrfCookie, readCookie, SESSION_COOKIE } from '../utils/cookies';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: TenantContext;
      /** How this request proved its identity — cookie requests need CSRF. */
      authMethod?: 'cookie' | 'bearer' | 'offline';
    }
  }
}

let defaultAuth: Promise<{ user: { id: string; email: string }; business: { id: string } }> | null = null;

async function resolveDefaultAuth() {
  if (!defaultAuth) {
    defaultAuth = ensureDefaultAuth().catch((err) => {
      defaultAuth = null;
      throw err;
    });
  }
  return defaultAuth;
}

/**
 * Protects /api routes. When AUTH_ENABLED=true a valid JWT is required and the
 * request is scoped to the caller's business. In single-owner offline mode the
 * default user/business is resolved so all tenant-scoped queries keep working.
 */
export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  try {
    let context: TenantContext;

    if (!env.AUTH_ENABLED) {
      const { user, business } = await resolveDefaultAuth();
      context = { userId: user.id, businessId: business.id, email: user.email };
      req.authMethod = 'offline';
    } else {
      const header = req.headers.authorization;
      const bearer = header?.startsWith('Bearer ') ? header.slice(7) : undefined;
      // Browser navigation (PDFs, exports, <img> tags) authenticates with the
      // httpOnly session cookie. API clients may still use a Bearer token.
      const cookieToken = readCookie(req, SESSION_COOKIE);
      const token = bearer ?? cookieToken;
      if (!token) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }
      req.authMethod = bearer ? 'bearer' : 'cookie';

      let payload: jwt.JwtPayload;
      try {
        payload = jwt.verify(token, env.JWT_SECRET) as jwt.JwtPayload;
      } catch {
        res.status(401).json({ error: 'Invalid or expired token' });
        return;
      }
      if (!payload.sub) {
        res.status(401).json({ error: 'Invalid token payload' });
        return;
      }

      const user = await prisma.user.findUnique({
        where: { id: String(payload.sub) },
        include: { business: { select: { id: true } } },
      });
      if (!user || user.status !== 'ACTIVE') {
        res.status(401).json({ error: 'Account is not available' });
        return;
      }
      if (user.tokenVersion !== Number(payload.tv ?? 0)) {
        res.status(401).json({ error: 'Session expired. Please sign in again.' });
        return;
      }
      if (!user.business) {
        res.status(409).json({ error: 'Business profile is missing' });
        return;
      }
      context = { userId: user.id, businessId: user.business.id, email: user.email };
      // Make sure an existing cookie session also has a CSRF token to echo.
      if (req.authMethod === 'cookie') ensureCsrfCookie(req, res);
    }

    req.auth = context;
    // Keep the tenant context alive for the whole async request lifecycle.
    tenantStore.run(context, () => next());
  } catch (err) {
    next(err);
  }
}

/** The authenticated business id; routes behind requireAuth always have one. */
export function businessId(req: Request): string {
  return req.auth?.businessId ?? DEFAULT_BUSINESS_ID;
}

/** The authenticated user id; routes behind requireAuth always have one. */
export function userId(req: Request): string {
  return req.auth?.userId ?? DEFAULT_USER_ID;
}
