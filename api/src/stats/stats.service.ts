import { Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { CheckResult } from '../checks/check-result.entity.js';
import type { MonitorStatus } from '../monitors/monitor.types.js';
import type {
  IncidentDto,
  MonitorStatsDto,
  SeriesPointDto,
  StatusPageDto,
} from './dto/stats-response.dto.js';
import { histogramQuantile } from './rollups.js';
import { RANGE_SQL } from './stats.types.js';
import type { OverallStatus, StatsRange } from './stats.types.js';

/** How many recent checks each monitor's uptime bar shows on the status page. */
const STATUS_PAGE_CHECKS = 60;

/**
 * Analytics computed in PostgreSQL, not in JavaScript. Every query reads
 * check_results through the (monitor_id, checked_at) index.
 * Numeric results are cast in SQL because the pg driver returns numeric and
 * bigint values as strings.
 */
@Injectable()
export class StatsService {
  constructor(private readonly dataSource: DataSource) {}

  async assertMonitorExists(monitorId: string): Promise<void> {
    const rows: unknown[] = await this.dataSource.query('SELECT 1 FROM monitors WHERE id = $1', [
      monitorId,
    ]);
    if (rows.length === 0) throw new NotFoundException('Monitor not found');
  }

  /** Uptime %, average and p95 latency, and a time series for one monitor. */
  async monitorStats(monitorId: string, range: StatsRange): Promise<MonitorStatsDto> {
    const { window, bucket, source } = RANGE_SQL[range];
    if (source === 'rollups') return this.rollupStats(monitorId, range, window, bucket);

    const [[summary], series] = await Promise.all([
      this.dataSource.query(
        `SELECT count(*)::int                                                         AS "totalChecks",
                round(100.0 * count(*) FILTER (WHERE is_up) / NULLIF(count(*), 0), 2)::float
                                                                                      AS "uptimePct",
                round(avg(response_time_ms) FILTER (WHERE is_up))::int                AS "avgMs",
                round(percentile_cont(0.95) WITHIN GROUP (ORDER BY response_time_ms)
                      FILTER (WHERE is_up))::int                                      AS "p95Ms"
           FROM check_results
          WHERE monitor_id = $1 AND checked_at >= now() - $2::interval`,
        [monitorId, window],
      ) as Promise<Omit<MonitorStatsDto, 'range' | 'series'>[]>,
      this.dataSource.query(
        `SELECT date_bin($3::interval, checked_at, TIMESTAMPTZ '2000-01-01') AS bucket,
                round(avg(response_time_ms) FILTER (WHERE is_up))::int      AS "avgMs",
                round(100.0 * count(*) FILTER (WHERE is_up) / count(*), 2)::float
                                                                            AS "uptimePct",
                count(*)::int                                               AS checks
           FROM check_results
          WHERE monitor_id = $1 AND checked_at >= now() - $2::interval
          GROUP BY bucket
          ORDER BY bucket`,
        [monitorId, window, bucket],
      ) as Promise<SeriesPointDto[]>,
    ]);

    return { range, ...summary, series };
  }

  /**
   * The same numbers from hourly roll-ups: exact counts, uptime and average
   * (sums add up across hours), and p95 estimated from the summed histogram.
   */
  private async rollupStats(
    monitorId: string,
    range: StatsRange,
    window: string,
    bucket: string,
  ): Promise<MonitorStatsDto> {
    const [[summary], [{ histogram }], series] = await Promise.all([
      this.dataSource.query(
        `SELECT coalesce(sum(checks), 0)::int                                          AS "totalChecks",
                round(100.0 * sum(up_checks) / NULLIF(sum(checks), 0), 2)::float       AS "uptimePct",
                round(sum(latency_sum_ms)::numeric / NULLIF(sum(latency_count), 0))::int AS "avgMs"
           FROM check_rollups_hourly
          WHERE monitor_id = $1 AND hour >= now() - $2::interval`,
        [monitorId, window],
      ) as Promise<Omit<MonitorStatsDto, 'range' | 'series' | 'p95Ms'>[]>,
      // Adds the hours' histograms slot by slot.
      this.dataSource.query(
        `SELECT array_agg(total ORDER BY slot) AS histogram
           FROM (SELECT h.slot, sum(h.n)::int AS total
                   FROM check_rollups_hourly r,
                        unnest(r.latency_histogram) WITH ORDINALITY AS h(n, slot)
                  WHERE r.monitor_id = $1 AND r.hour >= now() - $2::interval
                  GROUP BY h.slot) t`,
        [monitorId, window],
      ) as Promise<{ histogram: number[] | null }[]>,
      this.dataSource.query(
        `SELECT date_bin($3::interval, hour, TIMESTAMPTZ '2000-01-01')                      AS bucket,
                round(sum(latency_sum_ms)::numeric / NULLIF(sum(latency_count), 0))::int AS "avgMs",
                round(100.0 * sum(up_checks) / sum(checks), 2)::float                    AS "uptimePct",
                sum(checks)::int                                                         AS checks
           FROM check_rollups_hourly
          WHERE monitor_id = $1 AND hour >= now() - $2::interval
          GROUP BY 1
          ORDER BY 1`,
        [monitorId, window, bucket],
      ) as Promise<SeriesPointDto[]>,
    ]);
    return { range, ...summary, p95Ms: histogramQuantile(histogram ?? [], 0.95), series };
  }

  /** Latest checks, newest first. */
  recentChecks(monitorId: string, limit: number): Promise<CheckResult[]> {
    return this.dataSource.query(
      `SELECT id::text, monitor_id AS "monitorId", checked_at AS "checkedAt", is_up AS "isUp",
              status_code AS "statusCode", response_time_ms AS "responseTimeMs", error
         FROM check_results
        WHERE monitor_id = $1
        ORDER BY checked_at DESC
        LIMIT $2`,
      [monitorId, limit],
    );
  }

  /** Incident history, newest first; ongoing incidents count their duration up to now. */
  incidents(monitorId: string, limit = 50): Promise<IncidentDto[]> {
    return this.dataSource.query(
      `SELECT id, started_at AS "startedAt", resolved_at AS "resolvedAt", cause,
              extract(epoch FROM coalesce(resolved_at, now()) - started_at)::int AS "durationSeconds"
         FROM incidents
        WHERE monitor_id = $1
        ORDER BY started_at DESC
        LIMIT $2`,
      [monitorId, limit],
    );
  }

  /** 24-hour uptime % for many monitors in one query. Monitors without checks are absent. */
  async uptime24h(monitorIds: string[]): Promise<Map<string, number>> {
    if (monitorIds.length === 0) return new Map();
    const rows: { monitorId: string; uptimePct: number }[] = await this.dataSource.query(
      `SELECT monitor_id AS "monitorId",
              round(100.0 * count(*) FILTER (WHERE is_up) / count(*), 2)::float AS "uptimePct"
         FROM check_results
        WHERE monitor_id = ANY($1::uuid[]) AND checked_at >= now() - interval '24 hours'
        GROUP BY monitor_id`,
      [monitorIds],
    );
    return new Map(rows.map((r) => [r.monitorId, r.uptimePct]));
  }

  /**
   * The last `n` check results (oldest first) for many monitors in one query.
   * The LATERAL join runs an index-backed "top N" per monitor instead of N queries.
   */
  async recentByMonitor(monitorIds: string[], n: number): Promise<Map<string, boolean[]>> {
    const result = new Map<string, boolean[]>(monitorIds.map((id) => [id, []]));
    if (monitorIds.length === 0) return result;
    const rows: { monitorId: string; isUp: boolean }[] = await this.dataSource.query(
      `SELECT m.id AS "monitorId", r.is_up AS "isUp"
         FROM unnest($1::uuid[]) AS m(id)
        CROSS JOIN LATERAL (
              SELECT is_up, checked_at
                FROM check_results c
               WHERE c.monitor_id = m.id
               ORDER BY c.checked_at DESC
               LIMIT $2) r
        ORDER BY m.id, r.checked_at`,
      [monitorIds, n],
    );
    for (const row of rows) result.get(row.monitorId)?.push(row.isUp);
    return result;
  }

  /**
   * Data for the public status page: public monitors that are not paused.
   * Never includes monitor URLs, which may point at internal hosts.
   */
  async statusPage(): Promise<StatusPageDto> {
    const monitors: { id: string; name: string; status: MonitorStatus }[] =
      await this.dataSource.query(
        `SELECT id, name, status
           FROM monitors
          WHERE is_public AND is_active
          ORDER BY name`,
      );
    const ids = monitors.map((m) => m.id);
    const [uptime, recent] = await Promise.all([
      this.uptime24h(ids),
      this.recentByMonitor(ids, STATUS_PAGE_CHECKS),
    ]);

    return {
      overall: overallStatus(monitors.map((m) => m.status)),
      updatedAt: new Date(),
      monitors: monitors.map((m) => ({
        ...m,
        uptime24h: uptime.get(m.id) ?? null,
        recent: recent.get(m.id) ?? [],
      })),
    };
  }
}

/** All up (or nothing to show): operational. All down: major outage. Otherwise partial. */
export function overallStatus(statuses: MonitorStatus[]): OverallStatus {
  const down = statuses.filter((s) => s === 'DOWN').length;
  if (down === 0) return 'OPERATIONAL';
  if (down === statuses.length) return 'MAJOR_OUTAGE';
  return 'PARTIAL_OUTAGE';
}
