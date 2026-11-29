export const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

/** The last `n` month keys (YYYY-MM), oldest first, ending with the month of `now`. */
export function lastMonthKeys(n: number, now = new Date()): string[] {
  const keys: string[] = [];
  for (let i = n - 1; i >= 0; i--) keys.push(monthKey(new Date(now.getFullYear(), now.getMonth() - i, 1)));
  return keys;
}

export function startOfMonthsAgo(n: number, now = new Date()): Date {
  return new Date(now.getFullYear(), now.getMonth() - (n - 1), 1);
}

/** Sum rows into month buckets; rows outside `keys` are ignored. Returns one total per key, in order. */
export function bucketByMonth<T>(rows: T[], keys: string[], getDate: (r: T) => Date, getValue: (r: T) => number): number[] {
  const totals = new Map(keys.map((k) => [k, 0]));
  for (const r of rows) {
    const k = monthKey(getDate(r));
    if (totals.has(k)) totals.set(k, (totals.get(k) ?? 0) + getValue(r));
  }
  return keys.map((k) => Math.round((totals.get(k) ?? 0) * 100) / 100);
}
