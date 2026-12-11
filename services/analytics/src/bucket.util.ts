export type Granularity = 'day' | 'week' | 'month';

export interface Bucket {
  from: string;
  to: string;
}

/**
 * Splits [dateFrom, dateTo) into UTC-aligned buckets of the requested granularity. Used to turn
 * finance's single-window revenue report into a trend: analytics calls that existing endpoint
 * once per bucket rather than asking finance to add bucketing logic of its own.
 */
export function buildBuckets(dateFrom: string, dateTo: string, granularity: Granularity): Bucket[] {
  const start = new Date(dateFrom);
  const end = new Date(dateTo);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) return [];

  const buckets: Bucket[] = [];
  let cursor = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate()));

  while (cursor < end) {
    const next =
      granularity === 'day'
        ? new Date(cursor.getTime() + 24 * 60 * 60 * 1000)
        : granularity === 'week'
          ? new Date(cursor.getTime() + 7 * 24 * 60 * 60 * 1000)
          : new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, cursor.getUTCDate()));
    const bucketEnd = next < end ? next : end;
    buckets.push({ from: cursor.toISOString(), to: bucketEnd.toISOString() });
    cursor = next;
  }
  return buckets;
}
