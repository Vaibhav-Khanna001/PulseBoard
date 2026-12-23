import { IncidentUpdate } from '../../incidents/incident-update.entity.js';
// Response shapes, as classes so Swagger can document them.
import { ApiProperty } from '@nestjs/swagger';
import { MONITOR_STATUSES } from '../../monitors/monitor.types.js';
import type { MonitorStatus } from '../../monitors/monitor.types.js';
import { OVERALL_STATUSES, STATS_RANGES } from '../stats.types.js';
import type { OverallStatus, StatsRange } from '../stats.types.js';

export class SeriesPointDto {
  /** Start of the time bucket. */
  bucket: Date;
  /** Average latency of successful checks in the bucket; null if none succeeded. */
  @ApiProperty({ type: 'integer', nullable: true })
  avgMs: number | null;
  /** Share of successful checks in the bucket, 0–100. */
  uptimePct: number;
  /** Number of checks in the bucket. */
  @ApiProperty({ type: 'integer' })
  checks: number;
  /** Latency percentiles of successful checks in the bucket; null if none succeeded. */
  @ApiProperty({ type: 'integer', nullable: true })
  p50Ms: number | null;
  @ApiProperty({ type: 'integer', nullable: true })
  p95Ms: number | null;
  @ApiProperty({ type: 'integer', nullable: true })
  p99Ms: number | null;
}

export class MonitorStatsDto {
  @ApiProperty({ enum: STATS_RANGES })
  range: StatsRange;
  /** Number of checks in the range. */
  @ApiProperty({ type: 'integer' })
  totalChecks: number;
  /** Share of successful checks, 0–100; null when there are no checks in the range. */
  uptimePct: number | null;
  /** Average latency of successful checks, in ms. */
  @ApiProperty({ type: 'integer', nullable: true })
  avgMs: number | null;
  /**
   * 95th percentile latency of successful checks, in ms. For 30d and 90d it is
   * estimated from the hourly latency histograms.
   */
  @ApiProperty({ type: 'integer', nullable: true })
  p95Ms: number | null;
  /** Median latency of successful checks, in ms (estimated for 30d and 90d, like p95). */
  @ApiProperty({ type: 'integer', nullable: true })
  p50Ms: number | null;
  /** 99th percentile latency of successful checks, in ms (estimated for 30d and 90d). */
  @ApiProperty({ type: 'integer', nullable: true })
  p99Ms: number | null;
  /** Latency and uptime over time, oldest bucket first. */
  series: SeriesPointDto[];
}

export class IncidentDto {
  id: string;
  startedAt: Date;
  /** null while the incident is ongoing. */
  resolvedAt: Date | null;
  /** Error of the check that opened the incident, e.g. "HTTP 500" or "ECONNREFUSED". */
  cause: string;
  /** Length of the incident; counts up to now while it is ongoing. */
  @ApiProperty({ type: 'integer' })
  durationSeconds: number;
  /** Messages the team posted on the incident, oldest first. */
  @ApiProperty({ type: [IncidentUpdate] })
  updates: IncidentUpdate[];
}

/** An incident as the public sees it: no cause, which can name internal hosts. */
export class PublicIncidentDto {
  id: string;
  monitorName: string;
  @ApiProperty({ type: 'string', nullable: true })
  groupName: string | null;
  startedAt: Date;
  @ApiProperty({ type: 'string', format: 'date-time', nullable: true })
  resolvedAt: Date | null;
  @ApiProperty({ type: 'integer' })
  durationSeconds: number;
  @ApiProperty({ type: [IncidentUpdate] })
  updates: IncidentUpdate[];
}

export class IncidentHistoryDto {
  /** Newest first. */
  incidents: PublicIncidentDto[];
  /** Pass as `before` for the next page; null on the last page. */
  @ApiProperty({ type: 'string', format: 'date-time', nullable: true })
  nextBefore: string | null;
}

export class DailyUptimeDto {
  /** UTC day, YYYY-MM-DD. */
  date: string;
  /** Share of successful checks that day, 0–100; null when there were no checks. */
  @ApiProperty({ type: 'number', nullable: true })
  uptimePct: number | null;
}

export class StatusPageMonitorDto {
  id: string;
  name: string;
  /** The status page shows one section per group; null: the ungrouped section, listed last. */
  @ApiProperty({ type: 'string', nullable: true })
  groupName: string | null;
  @ApiProperty({ enum: MONITOR_STATUSES })
  status: MonitorStatus;
  /** Share of successful checks in the last 24 hours, 0–100; null before the first check. */
  uptime24h: number | null;
  /** Results of the latest checks (up to 60), oldest first. */
  recent: boolean[];
  /** When the monitor was last checked; null before its first check. Lets a reader judge freshness. */
  @ApiProperty({ type: 'string', format: 'date-time', nullable: true })
  lastCheckedAt: Date | null;
  /** Share of successful checks in the last 90 days, from hourly roll-ups. */
  @ApiProperty({ type: 'number', nullable: true })
  uptime90d: number | null;
  /** The last 90 UTC days, oldest first; today is last and still in progress. */
  days: DailyUptimeDto[];
}

/** A maintenance window as the status page shows it: only public services, by name. */
export class StatusMaintenanceDto {
  id: string;
  title: string;
  startsAt: Date;
  endsAt: Date;
  /** Names of the public services it affects. */
  services: string[];
}

export class StatusPageDto {
  /**
   * OPERATIONAL when nothing is down or slow, DEGRADED_PERFORMANCE when something is slow but
   * nothing is down, UNDER_MAINTENANCE when the only news is planned maintenance, MAJOR_OUTAGE
   * when everything outside maintenance is down, PARTIAL_OUTAGE otherwise.
   */
  @ApiProperty({ enum: OVERALL_STATUSES })
  overall: OverallStatus;
  updatedAt: Date;
  /** Public monitors that are not paused, by group then name. URLs are never included. */
  monitors: StatusPageMonitorDto[];
  /** Maintenance in progress or scheduled, soonest first; only windows with a public service. */
  maintenance: StatusMaintenanceDto[];
}
