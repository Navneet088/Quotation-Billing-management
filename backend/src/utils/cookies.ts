import { randomBytes } from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env';

/** Names are intentionally generic so they never hint at the framework. */
export const SESSION_COOKIE = 'qb_session';
export const CSRF_COOKIE = 'qb_csrf';

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** Minimal cookie reader — avoids a runtime dependency on cookie-parser. */
export function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    const key = part.slice(0, index).trim();
    if (key !== name) continue;
    try {
      return decodeURIComponent(part.slice(index + 1).trim());
    } catch {
      return part.slice(index + 1).trim();
    }
  }
  return undefined;
}

function baseCookie(maxAge: number) {
  return {
    httpOnly: true,
    secure: env.NODE_ENV === 'production' || env.COOKIE_SECURE,
    sameSite: env.COOKIE_SAME_SITE,
    path: '/',
    maxAge,
    ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
  } as const;
}

/** Stores the signed session JWT in an httpOnly cookie (never readable by JS). */
export function setSessionCookie(res: Response, token: string) {
  res.cookie(SESSION_COOKIE, token, baseCookie(WEEK_MS));
}

export function clearSessionCookie(res: Response) {
  const { maxAge: _maxAge, ...options } = baseCookie(0);
  res.clearCookie(SESSION_COOKIE, options);
}

/**
 * Double-submit CSRF token. The cookie is readable by the app (httpOnly false)
 * so the SPA can echo it in the X-CSRF-Token header; the server compares both.
 */
export function ensureCsrfCookie(req: Request, res: Response): string {
  const existing = readCookie(req, CSRF_COOKIE);
  if (existing) return existing;
  const token = randomBytes(24).toString('hex');
  res.cookie(CSRF_COOKIE, token, {
    httpOnly: false,
    secure: env.NODE_ENV === 'production' || env.COOKIE_SECURE,
    sameSite: env.COOKIE_SAME_SITE,
    path: '/',
    maxAge: WEEK_MS,
    ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
  });
  return token;
}

export function clearCsrfCookie(res: Response) {
  res.clearCookie(CSRF_COOKIE, {
    httpOnly: false,
    secure: env.NODE_ENV === 'production' || env.COOKIE_SECURE,
    sameSite: env.COOKIE_SAME_SITE,
    path: '/',
    ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
  });
}

/**
 * Rejects cookie-authenticated state-changing requests that do not echo the
 * CSRF token. Bearer-token clients (scripts, mobile integrations) are exempt:
 * they are not vulnerable to cross-site request forgery because the browser
 * never attaches their credentials automatically.
 */
export function requireCsrf(req: Request, res: Response, next: NextFunction) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.authMethod === 'bearer') return next();
  if (req.authMethod !== 'cookie') return next();

  const cookie = readCookie(req, CSRF_COOKIE);
  const header = req.headers['x-csrf-token'];
  const headerToken = Array.isArray(header) ? header[0] : header;
  if (!cookie || !headerToken || cookie !== headerToken) {
    res.status(403).json({ error: 'Security check failed. Refresh the page and try again.' });
    return;
  }
  next();
}
