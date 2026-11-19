import { Prisma, PrismaClient } from '@prisma/client';

export const prisma = new PrismaClient({
  log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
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
