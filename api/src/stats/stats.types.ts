import type { MonitorStatus } from '../monitors/monitor.types.js';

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

export interface SeriesPoint {
  bucket: Date;
  /** Average latency of successful checks in the bucket; null if none succeeded. */
  avgMs: number | null;
  uptimePct: number;
  checks: number;
}

export interface MonitorStats {
  range: StatsRange;
  totalChecks: number;
  /** null when there are no checks in the range. */
  uptimePct: number | null;
  avgMs: number | null;
  p95Ms: number | null;
  series: SeriesPoint[];
}

export interface IncidentView {
  id: string;
  startedAt: Date;
  resolvedAt: Date | null;
  cause: string;
  /** Up to now for ongoing incidents. */
  durationSeconds: number;
}

export const OVERALL_STATUSES = ['OPERATIONAL', 'PARTIAL_OUTAGE', 'MAJOR_OUTAGE'] as const;
export type OverallStatus = (typeof OVERALL_STATUSES)[number];

export interface StatusPageMonitor {
  id: string;
  name: string;
  status: MonitorStatus;
  uptime24h: number | null;
  /** Results of the latest checks, oldest first. */
  recent: boolean[];
}

export interface StatusPage {
  overall: OverallStatus;
  updatedAt: Date;
  monitors: StatusPageMonitor[];
}
