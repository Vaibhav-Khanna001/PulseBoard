import { Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { IncidentsService } from '../incidents/incidents.service.js';
import type { CheckResult } from '../checks/check-result.entity.js';
import type { MonitorStatus } from '../monitors/monitor.types.js';
import type {
  IncidentHistoryDto,
  PublicIncidentDto,
  DailyUptimeDto,
  IncidentDto,
  MonitorStatsDto,
  SeriesPointDto,
  StatusMaintenanceDto,
  StatusPageDto,
} from './dto/stats-response.dto.js';
import { HISTOGRAM_SIZE, latencyPercentiles } from './rollups.js';
import { RANGE_SQL } from './stats.types.js';
import type { OverallStatus, StatsRange } from './stats.types.js';

/** p50, p95 and p99 of successful checks' response times, as one sort per group. */
const PERCENTILES_SQL = `percentile_cont(ARRAY[0.5, 0.95, 0.99]) WITHIN GROUP (ORDER BY response_time_ms)
                         FILTER (WHERE is_up)`;

/** How many recent checks each monitor's uptime bar shows on the status page. */
const STATUS_PAGE_CHECKS = 60;
/** Days of history per monitor on the status page, today included. */
export const STATUS_PAGE_DAYS = 90;

/**
 * Analytics computed in PostgreSQL, not in JavaScript. Every query reads
 * check_results through the (monitor_id, checked_at) index.
 * Numeric results are cast in SQL because the pg driver returns numeric and
 * bigint values as strings.
 */
@Injectable()
export class StatsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly incidentsService: IncidentsService,
  ) {}

  async assertMonitorExists(monitorId: string): Promise<void> {
    const rows: unknown[] = await this.dataSource.query('SELECT 1 FROM monitors WHERE id = $1', [
      monitorId,
    ]);
    if (rows.length === 0) throw new NotFoundException('Monitor not found');
  }

  /** Uptime %, average and p50/p95/p99 latency, and a time series for one monitor. */
  async monitorStats(monitorId: string, range: StatsRange): Promise<MonitorStatsDto> {
    const { window, bucket, source } = RANGE_SQL[range];
    if (source === 'rollups') return this.rollupStats(monitorId, range, window, bucket);

    // One sort per group yields all three percentiles: q is [p50, p95, p99].
    const [[summary], series] = await Promise.all([
      this.dataSource.query(
        `SELECT "totalChecks", "uptimePct", "avgMs",
                round(q[1])::int AS "p50Ms", round(q[2])::int AS "p95Ms", round(q[3])::int AS "p99Ms"
           FROM (SELECT count(*)::int                                                   AS "totalChecks",
                        round(100.0 * count(*) FILTER (WHERE is_up) / NULLIF(count(*), 0), 2)::float
                                                                                        AS "uptimePct",
                        round(avg(response_time_ms) FILTER (WHERE is_up))::int          AS "avgMs",
                        ${PERCENTILES_SQL}                                              AS q
                   FROM check_results
                  WHERE monitor_id = $1 AND checked_at >= now() - $2::interval) s`,
        [monitorId, window],
      ) as Promise<Omit<MonitorStatsDto, 'range' | 'series'>[]>,
      this.dataSource.query(
        `SELECT bucket, "avgMs", "uptimePct", checks,
                round(q[1])::int AS "p50Ms", round(q[2])::int AS "p95Ms", round(q[3])::int AS "p99Ms"
           FROM (SELECT date_bin($3::interval, checked_at, TIMESTAMPTZ '2000-01-01') AS bucket,
                        round(avg(response_time_ms) FILTER (WHERE is_up))::int      AS "avgMs",
                        round(100.0 * count(*) FILTER (WHERE is_up) / count(*), 2)::float
                                                                                    AS "uptimePct",
                        count(*)::int                                               AS checks,
                        ${PERCENTILES_SQL}                                          AS q
                   FROM check_results
                  WHERE monitor_id = $1 AND checked_at >= now() - $2::interval
                  GROUP BY 1) s
          ORDER BY bucket`,
        [monitorId, window, bucket],
      ) as Promise<SeriesPointDto[]>,
    ]);

    return { range, ...summary, series };
  }

  /**
   * The same numbers from hourly roll-ups: exact counts, uptime and average
   * (sums add up across hours), and percentiles interpolated from the summed
   * histograms, for the whole range and per bucket.
   */
  private async rollupStats(
    monitorId: string,
    range: StatsRange,
    window: string,
    bucket: string,
  ): Promise<MonitorStatsDto> {
    const [[summary], rows, slots] = await Promise.all([
      this.dataSource.query(
        `SELECT coalesce(sum(checks), 0)::int                                          AS "totalChecks",
                round(100.0 * sum(up_checks) / NULLIF(sum(checks), 0), 2)::float       AS "uptimePct",
                round(sum(latency_sum_ms)::numeric / NULLIF(sum(latency_count), 0))::int AS "avgMs"
           FROM check_rollups_hourly
          WHERE monitor_id = $1 AND hour >= now() - $2::interval`,
        [monitorId, window],
      ) as Promise<Pick<MonitorStatsDto, 'totalChecks' | 'uptimePct' | 'avgMs'>[]>,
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
      ) as Promise<Omit<SeriesPointDto, 'p50Ms' | 'p95Ms' | 'p99Ms'>[]>,
      // Each bucket's histogram: the hours' histograms added slot by slot.
      this.dataSource.query(
        `SELECT date_bin($3::interval, r.hour, TIMESTAMPTZ '2000-01-01') AS bucket,
                h.slot::int AS slot, sum(h.n)::int AS n
           FROM check_rollups_hourly r,
                unnest(r.latency_histogram) WITH ORDINALITY AS h(n, slot)
          WHERE r.monitor_id = $1 AND r.hour >= now() - $2::interval
          GROUP BY 1, 2`,
        [monitorId, window, bucket],
      ) as Promise<{ bucket: Date; slot: number; n: number }[]>,
    ]);

    const total: number[] = new Array<number>(HISTOGRAM_SIZE).fill(0);
    const byBucket = new Map<number, number[]>();
    for (const { bucket: b, slot, n } of slots) {
      const key = new Date(b).getTime();
      const counts = byBucket.get(key) ?? new Array<number>(HISTOGRAM_SIZE).fill(0);
      counts[slot - 1] += n; // ORDINALITY counts from 1
      total[slot - 1] += n;
      byBucket.set(key, counts);
    }
    return {
      range,
      ...summary,
      ...latencyPercentiles(total),
      series: rows.map((row) => ({
        ...row,
        ...latencyPercentiles(byBucket.get(new Date(row.bucket).getTime()) ?? []),
      })),
    };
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
  async incidents(monitorId: string, limit = 50): Promise<IncidentDto[]> {
    const rows: Omit<IncidentDto, 'updates'>[] = await this.dataSource.query(
      `SELECT id, started_at AS "startedAt", resolved_at AS "resolvedAt", cause,
              extract(epoch FROM coalesce(resolved_at, now()) - started_at)::int AS "durationSeconds"
         FROM incidents
        WHERE monitor_id = $1
        ORDER BY started_at DESC
        LIMIT $2`,
      [monitorId, limit],
    );
    return this.withUpdates(rows);
  }

  /**
   * Incidents of the monitors on the status page (public, active), newest
   * first, a page at a time. Keyset paging on started_at keeps every page
   * fast; the cause is left out because errors can name internal hosts.
   */
  async incidentHistory(limit: number, before?: string): Promise<IncidentHistoryDto> {
    const rows: (Omit<PublicIncidentDto, 'updates'> & { startedAt: Date })[] =
      await this.dataSource.query(
        `SELECT i.id, m.name AS "monitorName", m.group_name AS "groupName",
                i.started_at AS "startedAt", i.resolved_at AS "resolvedAt",
                extract(epoch FROM coalesce(i.resolved_at, now()) - i.started_at)::int
                  AS "durationSeconds"
           FROM incidents i
           JOIN monitors m ON m.id = i.monitor_id
          WHERE m.is_public AND m.is_active
            AND i.started_at < coalesce($2::timestamptz, 'infinity')
          ORDER BY i.started_at DESC
          LIMIT $1`,
        [limit + 1, before ?? null],
      );
    const page = rows.slice(0, limit);
    return {
      incidents: await this.withUpdates(page),
      // shortcut: the cursor has millisecond precision, so a second incident in the same
      // millisecond as a page's last one is skipped; use (started_at, id) if that ever matters.
      nextBefore: rows.length > limit ? page.at(-1)!.startedAt.toISOString() : null,
    };
  }

  private async withUpdates<T extends { id: string }>(rows: T[]) {
    const updates = await this.incidentsService.updatesFor(rows.map((r) => r.id));
    return rows.map((r) => ({ ...r, updates: updates.get(r.id) ?? [] }));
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
   * Daily uptime for the last `STATUS_PAGE_DAYS` UTC days per monitor, from the
   * hourly roll-ups, plus the uptime over all of them. Every day is present;
   * days without checks are null, never 0%. One query: days are generated in
   * SQL and joined to each monitor's roll-ups through the primary key.
   */
  async dailyUptime(
    monitorIds: string[],
  ): Promise<Map<string, { days: DailyUptimeDto[]; uptimePct: number | null }>> {
    const result = new Map<string, { days: DailyUptimeDto[]; uptimePct: number | null }>();
    if (monitorIds.length === 0) return result;
    const rows: { monitorId: string; date: string; checks: number; up: number }[] =
      await this.dataSource.query(
        `SELECT m.id AS "monitorId", d.day::date::text AS date,
                coalesce(sum(r.checks), 0)::int AS checks, coalesce(sum(r.up_checks), 0)::int AS up
           FROM unnest($1::uuid[]) AS m(id)
          CROSS JOIN generate_series((now() AT TIME ZONE 'UTC')::date - ($2::int - 1),
                                     (now() AT TIME ZONE 'UTC')::date, interval '1 day') AS d(day)
           LEFT JOIN check_rollups_hourly r
                  ON r.monitor_id = m.id
                 AND r.hour >= d.day AT TIME ZONE 'UTC'
                 AND r.hour < (d.day + interval '1 day') AT TIME ZONE 'UTC'
          GROUP BY m.id, d.day
          ORDER BY m.id, d.day`,
        [monitorIds, STATUS_PAGE_DAYS],
      );
    const pct = (up: number, checks: number) =>
      checks === 0 ? null : Math.round((10_000 * up) / checks) / 100;
    const totals = new Map<string, { checks: number; up: number }>();
    for (const row of rows) {
      const entry = result.get(row.monitorId) ?? { days: [], uptimePct: null };
      entry.days.push({ date: row.date, uptimePct: pct(row.up, row.checks) });
      result.set(row.monitorId, entry);
      const total = totals.get(row.monitorId) ?? { checks: 0, up: 0 };
      totals.set(row.monitorId, { checks: total.checks + row.checks, up: total.up + row.up });
    }
    for (const [id, total] of totals) result.get(id)!.uptimePct = pct(total.up, total.checks);
    return result;
  }

  /**
   * Data for the public status page: public monitors that are not paused.
   * Never includes monitor URLs, which may point at internal hosts.
   */
  async statusPage(): Promise<StatusPageDto> {
    const monitors: {
      id: string;
      name: string;
      groupName: string | null;
      status: MonitorStatus;
      lastCheckedAt: Date | null;
    }[] = await this.dataSource.query(
      `SELECT id, name, group_name AS "groupName", status, last_checked_at AS "lastCheckedAt"
         FROM monitors
        WHERE is_public AND is_active
        ORDER BY group_name NULLS LAST, name`,
    );
    const ids = monitors.map((m) => m.id);
    const [uptime, recent, daily, maintenance] = await Promise.all([
      this.uptime24h(ids),
      this.recentByMonitor(ids, STATUS_PAGE_CHECKS),
      this.dailyUptime(ids),
      this.dataSource.query(
        `SELECT w.id, w.title, w.starts_at AS "startsAt", w.ends_at AS "endsAt",
                array_agg(m.name ORDER BY m.name) AS services
           FROM maintenance_windows w
           JOIN maintenance_window_monitors wm ON wm.maintenance_window_id = w.id
           JOIN monitors m ON m.id = wm.monitor_id AND m.is_public AND m.is_active
          WHERE w.ends_at > now()
          GROUP BY w.id
          ORDER BY w.starts_at`,
      ) as Promise<StatusMaintenanceDto[]>,
    ]);

    return {
      overall: overallStatus(monitors.map((m) => m.status)),
      updatedAt: new Date(),
      monitors: monitors.map((m) => ({
        ...m,
        uptime24h: uptime.get(m.id) ?? null,
        recent: recent.get(m.id) ?? [],
        uptime90d: daily.get(m.id)?.uptimePct ?? null,
        days: daily.get(m.id)?.days ?? [],
      })),
      maintenance,
    };
  }
}

/**
 * The worst thing happening wins. Something down: a major outage if everything
 * outside maintenance is down, a partial outage otherwise. Then degraded
 * performance, then planned maintenance, then operational.
 */
export function overallStatus(statuses: MonitorStatus[]): OverallStatus {
  const checked = statuses.filter((s) => s !== 'MAINTENANCE');
  const down = checked.filter((s) => s === 'DOWN').length;
  if (down > 0) return down === checked.length ? 'MAJOR_OUTAGE' : 'PARTIAL_OUTAGE';
  if (checked.includes('DEGRADED')) return 'DEGRADED_PERFORMANCE';
  if (checked.length < statuses.length) return 'UNDER_MAINTENANCE';
  return 'OPERATIONAL';
}
