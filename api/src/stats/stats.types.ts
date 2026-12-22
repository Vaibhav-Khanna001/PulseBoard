export const STATS_RANGES = ['1h', '24h', '7d', '30d', '90d'] as const;
export type StatsRange = (typeof STATS_RANGES)[number];

/**
 * Window, bucket size and source per range. A whitelist: user input picks a
 * key here and is never interpolated into SQL. Raw checks are kept for 7 days,
 * so longer ranges read the hourly roll-ups.
 */
export const RANGE_SQL: Record<
  StatsRange,
  { window: string; bucket: string; source: 'checks' | 'rollups' }
> = {
  '1h': { window: '1 hour', bucket: '1 minute', source: 'checks' },
  '24h': { window: '24 hours', bucket: '15 minutes', source: 'checks' },
  '7d': { window: '7 days', bucket: '2 hours', source: 'checks' },
  '30d': { window: '30 days', bucket: '6 hours', source: 'rollups' },
  '90d': { window: '90 days', bucket: '1 day', source: 'rollups' },
};

export const OVERALL_STATUSES = [
  'OPERATIONAL',
  'DEGRADED_PERFORMANCE',
  'UNDER_MAINTENANCE',
  'PARTIAL_OUTAGE',
  'MAJOR_OUTAGE',
] as const;
export type OverallStatus = (typeof OVERALL_STATUSES)[number];
