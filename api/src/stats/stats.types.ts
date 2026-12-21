export const STATS_RANGES = ['1h', '24h', '7d'] as const;
export type StatsRange = (typeof STATS_RANGES)[number];

/**
 * Window and bucket size per range. A whitelist: user input picks a key here
 * and is never interpolated into SQL.
 */
export const RANGE_SQL: Record<StatsRange, { window: string; bucket: string }> = {
  '1h': { window: '1 hour', bucket: '1 minute' },
  '24h': { window: '24 hours', bucket: '15 minutes' },
  '7d': { window: '7 days', bucket: '2 hours' },
};

export const OVERALL_STATUSES = ['OPERATIONAL', 'PARTIAL_OUTAGE', 'MAJOR_OUTAGE'] as const;
export type OverallStatus = (typeof OVERALL_STATUSES)[number];
