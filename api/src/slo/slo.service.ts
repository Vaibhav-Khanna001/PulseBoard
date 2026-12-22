import { Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { BURN_WINDOWS, SLO_WINDOW_DAYS, burnLevel, burnRate, errorBudget } from './slo.js';
import type { BurnWindow, WindowCounts } from './slo.js';
import type { SloDto } from './dto/slo-response.dto.js';

const WINDOW_INTERVALS: Record<BurnWindow, string> = {
  '5m': '5 minutes',
  '30m': '30 minutes',
  '1h': '1 hour',
  '6h': '6 hours',
};

// Constants only, never user input: one count pair per burn window.
const WINDOW_COLUMNS = BURN_WINDOWS.map((w) => {
  const since = `c.checked_at >= now() - interval '${WINDOW_INTERVALS[w]}'`;
  return `count(c.id) FILTER (WHERE ${since})::int AS "total_${w}",
          count(c.id) FILTER (WHERE ${since} AND NOT c.is_up)::int AS "failed_${w}"`;
}).join(',\n');

export type BurnWindows = Record<BurnWindow, WindowCounts>;

@Injectable()
export class SloService {
  constructor(private readonly dataSource: DataSource) {}

  /** Check counts in each burn window (raw checks, last 6 hours) for many monitors at once. */
  async windowCounts(monitorIds: string[]): Promise<Map<string, BurnWindows>> {
    const rows: Record<string, string | number>[] = await this.dataSource.query(
      `SELECT m.id AS "monitorId", ${WINDOW_COLUMNS}
         FROM unnest($1::uuid[]) AS m(id)
         LEFT JOIN check_results c
           ON c.monitor_id = m.id AND c.checked_at >= now() - interval '6 hours'
        GROUP BY m.id`,
      [monitorIds],
    );
    return new Map(
      rows.map((r) => {
        const windows = Object.fromEntries(
          BURN_WINDOWS.map((w) => [
            w,
            { total: Number(r[`total_${w}`]), failed: Number(r[`failed_${w}`]) },
          ]),
        ) as BurnWindows;
        return [String(r.monitorId), windows];
      }),
    );
  }

  /** Check counts over the SLO window, from hourly roll-ups, for many monitors at once. */
  async monthCounts(monitorIds: string[]): Promise<Map<string, WindowCounts>> {
    // shortcut: roll-ups lag raw checks by up to 10 minutes; fine for a 30-day window.
    const rows: (WindowCounts & { monitorId: string })[] = await this.dataSource.query(
      `SELECT m.id AS "monitorId",
              coalesce(sum(r.checks), 0)::int AS total,
              coalesce(sum(r.checks - r.up_checks), 0)::int AS failed
         FROM unnest($1::uuid[]) AS m(id)
         LEFT JOIN check_rollups_hourly r
           ON r.monitor_id = m.id AND r.hour >= date_trunc('hour', now()) - $2::interval
        GROUP BY m.id`,
      [monitorIds, `${SLO_WINDOW_DAYS} days`],
    );
    return new Map(rows.map((r) => [r.monitorId, { total: r.total, failed: r.failed }]));
  }

  /** The 30-day error budget and current burn rates for one monitor's SLO. */
  async budget(monitorId: string): Promise<SloDto> {
    const [monitor]: { sloTarget: number | null }[] = await this.dataSource.query(
      `SELECT slo_target AS "sloTarget" FROM monitors WHERE id = $1`,
      [monitorId],
    );
    if (!monitor) throw new NotFoundException('Monitor not found');
    if (monitor.sloTarget === null) throw new NotFoundException('This monitor has no SLO');
    const target = monitor.sloTarget;

    const month = (await this.monthCounts([monitorId])).get(monitorId)!;
    const windows = (await this.windowCounts([monitorId])).get(monitorId)!;
    const budget = errorBudget(month, target);

    return {
      target,
      windowDays: SLO_WINDOW_DAYS,
      totalChecks: month.total,
      failedChecks: month.failed,
      uptimePct:
        month.total === 0
          ? null
          : Math.round((10000 * (month.total - month.failed)) / month.total) / 100,
      allowedFailures: budget.allowedFailures,
      budgetRemainingPct: budget.remainingPct,
      windows: BURN_WINDOWS.map((w) => {
        const rate = burnRate(windows[w], target);
        return {
          window: w,
          totalChecks: windows[w].total,
          failedChecks: windows[w].failed,
          burnRate: rate === null ? null : Math.round(rate * 100) / 100,
        };
      }),
      alertLevel: burnLevel(windows, target),
    };
  }
}
