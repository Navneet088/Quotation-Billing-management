import { randomUUID } from 'node:crypto';
import { NextFunction, Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { ZodError } from 'zod';
import { HttpError } from '../utils/http';
import { isTransientDatabaseError } from '../config/prisma';

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message, details: err.details });
  }
  if (err instanceof ZodError) {
    return res.status(400).json({ error: 'Validation failed', details: err.flatten() });
  }

  // Malformed JSON body (Express body-parser raises a SyntaxError with `body`).
  if (err instanceof SyntaxError && 'body' in err) {
    return res.status(400).json({ error: 'Request body is not valid JSON' });
  }

  if (err instanceof Prisma.PrismaClientValidationError) {
    console.error(`[api] ${req.method} ${req.path} invalid Prisma query:`, err.message);
    return res.status(400).json({ error: 'Some of the submitted values are not valid. Please review the form and try again.' });
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') return res.status(409).json({ error: 'Duplicate value', details: err.meta });
    if (err.code === 'P2025') return res.status(404).json({ error: 'Record not found' });
    if (err.code === 'P2003') return res.status(409).json({ error: 'Record is referenced by other data' });
  }

  // Temporary database trouble: pool exhausted, cold pooler, network blip.
  // 503 + Retry-After tells the frontend this is safe to retry (reads are
  // retried automatically; for writes the user can press save again).
  if (isTransientDatabaseError(err)) {
    console.error(`[api] ${req.method} ${req.path} database temporarily unavailable:`, err);
    res.setHeader('Retry-After', '3');
    return res.status(503).json({
      error: 'Server is temporarily busy. Please try again in a few seconds.',
      retryable: true,
    });
  }

  const requestId = randomUUID().slice(0, 8);
  console.error(`[api] ${req.method} ${req.path} failed (request ${requestId}):`, err);
  res.setHeader('X-Request-Id', requestId);
  res.status(500).json({ error: 'Internal server error', requestId });
}

export function notFoundHandler(_req: Request, res: Response) {
  res.status(404).json({ error: 'Not found' });
}
