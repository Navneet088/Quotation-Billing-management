import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';

/** Protects /api routes when AUTH_ENABLED=true; pass-through in single-owner offline mode. */
export function requireAuth(req: Request, res: Response, next: NextFunction) {
  if (!env.AUTH_ENABLED) return next();
  const header = req.headers.authorization;
  const token = header?.startsWith('Bearer ') ? header.slice(7) : undefined;
  if (!token) return res.status(401).json({ error: 'Authentication required' });
  try {
    jwt.verify(token, env.JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired token' });
  }
}
