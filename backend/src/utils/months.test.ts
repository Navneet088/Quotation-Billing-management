import { describe, expect, it } from 'vitest';
import { bucketByMonth, lastMonthKeys, startOfMonthsAgo } from './months';

describe('months util', () => {
  const now = new Date(2026, 10, 11); // 11 Nov 2026

  it('returns the last N month keys oldest first, crossing year boundaries', () => {
    expect(lastMonthKeys(4, now)).toEqual(['2026-08', '2026-09', '2026-10', '2026-11']);
    expect(lastMonthKeys(3, new Date(2026, 0, 5))).toEqual(['2025-11', '2025-12', '2026-01']);
  });

  it('starts the window on the first of the oldest month', () => {
    expect(startOfMonthsAgo(12, now)).toEqual(new Date(2025, 11, 1));
  });

  it('buckets values, ignoring rows outside the window and avoiding float drift', () => {
    const keys = lastMonthKeys(2, now);
    const rows = [
      { d: new Date(2026, 9, 3), v: 0.1 },
      { d: new Date(2026, 9, 20), v: 0.2 },
      { d: new Date(2026, 10, 1), v: 50 },
      { d: new Date(2025, 0, 1), v: 999 },
    ];
    expect(bucketByMonth(rows, keys, (r) => r.d, (r) => r.v)).toEqual([0.3, 50]);
  });
});
