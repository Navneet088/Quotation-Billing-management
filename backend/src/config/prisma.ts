import { Prisma, PrismaClient } from '@prisma/client';

/**
 * Serverless (Vercel) me har function instance apna Prisma connection pool
 * kholta hai. Supabase ka pooler total clients limit karta hai, isliye burst
 * traffic par kuch requests "Internal server error" (P2024 / too many clients)
 * se fail ho jaati hain. Vercel par ek instance ek waqt me ek hi request
 * handle karta hai, to ek hi connection kaafi hai.
 *
 * Local dev / long-running server par Prisma ka default pool hi rehta hai.
 */
function resolveDatasourceUrl(): string | undefined {
  const raw = process.env.DATABASE_URL;
  if (!raw || !process.env.VERCEL) return undefined;
  try {
    const url = new URL(raw);
    if (!url.searchParams.has('connection_limit')) url.searchParams.set('connection_limit', '1');
    if (!url.searchParams.has('pool_timeout')) url.searchParams.set('pool_timeout', '20');
    if (!url.searchParams.has('connect_timeout')) url.searchParams.set('connect_timeout', '15');
    return url.toString();
  } catch {
    return undefined;
  }
}

const datasourceUrl = resolveDatasourceUrl();

export const prisma = new PrismaClient({
  log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  ...(datasourceUrl ? { datasourceUrl } : {}),
});

const TRANSIENT_PRISMA_CODES = new Set([
  'P1001', // database server not reachable
  'P1002', // database server timed out
  'P1008', // operation timed out
  'P1017', // server closed the connection
  'P2024', // connection pool timed out
  'P2034', // transaction conflict / deadlock, safe to retry
]);

/**
 * Errors that are usually temporary (network blip, cold Supabase pooler,
 * connection pool full). Handlers map these to HTTP 503 instead of a generic
 * 500 so the frontend can show "try again" and know it is safe to retry reads.
 */
export function isTransientDatabaseError(err: unknown): boolean {
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    return TRANSIENT_PRISMA_CODES.has(err.code);
  }
  if (err instanceof Prisma.PrismaClientInitializationError) return true;
  if (err instanceof Prisma.PrismaClientUnknownRequestError) {
    return /connection|timeout|timed out|terminated|closed|econnreset|too many clients/i.test(err.message);
  }
  return false;
}

const READ_ACTIONS = /^(find|count|aggregate|groupBy)/;
const MAX_READ_ATTEMPTS = 3;

/**
 * Reads are idempotent, so a transient connection failure can be retried
 * safely. Writes are never retried automatically - a timeout may happen after
 * the row was already committed.
 */
prisma.$use(async (params, next) => {
  if (params.runInTransaction || !READ_ACTIONS.test(params.action)) {
    return next(params);
  }

  let lastError: unknown;
  for (let attempt = 1; attempt <= MAX_READ_ATTEMPTS; attempt += 1) {
    try {
      return await next(params);
    } catch (err) {
      lastError = err;
      if (!isTransientDatabaseError(err) || attempt === MAX_READ_ATTEMPTS) throw err;
      await new Promise((resolve) => setTimeout(resolve, 150 * attempt));
    }
  }
  throw lastError;
});

/**
 * Interactive transactions that touch several tables (documents, numbering,
 * payments). Prisma's default 5 s budget is tight when PostgreSQL is remote —
 * e.g. the Supabase pooler in Tokyo from an Indian connection — so give them
 * more room. Batch `$transaction([...])` calls are unaffected.
 */
export const TX_OPTIONS = { maxWait: 10_000, timeout: 25_000 } as const;

export function runTransaction<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>) {
  return prisma.$transaction(fn, TX_OPTIONS);
}
