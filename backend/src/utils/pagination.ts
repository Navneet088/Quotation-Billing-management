import { z } from 'zod';

export const listQuerySchema = z.object({
  q: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  sort: z.string().optional(),
  order: z.enum(['asc', 'desc']).default('desc'),
});

export type ListQuery = z.infer<typeof listQuerySchema>;

export function skipTake(q: ListQuery) {
  return { skip: (q.page - 1) * q.limit, take: q.limit };
}

export const paginated = <T>(items: T[], total: number, q: ListQuery) => ({
  items,
  total,
  page: q.page,
  limit: q.limit,
  pages: Math.max(1, Math.ceil(total / q.limit)),
});
