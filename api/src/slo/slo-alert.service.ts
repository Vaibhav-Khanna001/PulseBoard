import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { DataSource } from 'typeorm';
import type { AlertEvent } from '../alerts/alert-message.js';
import { AlertsService } from '../alerts/alerts.service.js';
import type { DeliveryTarget } from '../alerts/alerts.service.js';
import { ChannelsService } from '../channels/channels.service.js';
import { burnLevel, burnRate, BURN_RULES, errorBudget, sloAlertType } from './slo.js';
import type { SloAlertLevel } from './slo.js';
import { SloService } from './slo.service.js';

/** Any number, unique to this job; held only for the length of one evaluation. */
const SLO_ALERT_LOCK = 10_102_026;

interface SloMonitor {
  id: string;
  name: string;
  url: string;
  sloTarget: number;
  sloAlertLevel: SloAlertLevel;
}

/**
 * Every minute, works out each SLO's burn-rate level and alerts when it rises,
 * or falls back to NONE. The level last alerted on is stored on the monitor and
 * changed with a compare-and-set, so a level change alerts once even if two
 * replicas evaluate at the same moment; the try-lock just saves the work.
 */
@Injectable()
export class SloAlertService {
  private readonly logger = new Logger(SloAlertService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly slo: SloService,
    private readonly alerts: AlertsService,
  ) {}

  @Interval(60_000)
  async evaluateAndLog(): Promise<void> {
    try {
      await this.evaluate();
    } catch (err) {
      this.logger.error(`SLO evaluation failed: ${String(err)}`);
    }
  }

  /** Returns the level changes made, or null if another replica holds the lock. */
  async evaluate(): Promise<{ monitorId: string; level: SloAlertLevel }[] | null> {
    const queued: { target: DeliveryTarget; event: AlertEvent }[] = [];

    const changes = await this.dataSource.transaction(async (em) => {
      const [{ locked }] = (await em.query('SELECT pg_try_advisory_xact_lock($1) AS locked', [
        SLO_ALERT_LOCK,
      ])) as [{ locked: boolean }];
      if (!locked) return null;

      // A removed SLO leaves nothing to alert on.
      await em.query(
        `UPDATE monitors SET slo_alert_level = 'NONE'
          WHERE slo_target IS NULL AND slo_alert_level <> 'NONE'`,
      );
      const monitors: SloMonitor[] = await em.query(
        `SELECT id, name, url, slo_target AS "sloTarget", slo_alert_level AS "sloAlertLevel"
           FROM monitors
          WHERE slo_target IS NOT NULL AND is_active`,
      );
      if (monitors.length === 0) return [];
      const ids = monitors.map((m) => m.id);
      const [windows, months] = await Promise.all([
        this.slo.windowCounts(ids),
        this.slo.monthCounts(ids),
      ]);

      const made: { monitorId: string; level: SloAlertLevel }[] = [];
      for (const m of monitors) {
        const w = windows.get(m.id)!;
        const level = burnLevel(w, m.sloTarget);
        if (level === m.sloAlertLevel) continue;
        const [, updated] = (await em.query(
          `UPDATE monitors SET slo_alert_level = $2 WHERE id = $1 AND slo_alert_level = $3`,
          [m.id, level, m.sloAlertLevel],
        )) as [unknown, number];
        if (updated === 0) continue; // another replica got there first
        made.push({ monitorId: m.id, level });

        const type = sloAlertType(m.sloAlertLevel, level);
        if (!type) continue;
        const targets = await ChannelsService.targetsFor(em, m.id, 'slo');
        // The rule that fired names the window; the all-clear reports the last hour.
        const window = BURN_RULES.find((r) => r.level === level)?.long ?? '1h';
        const rate = burnRate(w[window], m.sloTarget);
        const event: AlertEvent = {
          type,
          monitor: { id: m.id, name: m.name, url: m.url },
          cause: null,
          startedAt: new Date(),
          resolvedAt: null,
          link: this.alerts.linkFor(m.id),
          slo: {
            target: m.sloTarget,
            window,
            burnRate: rate === null ? null : Math.round(rate * 10) / 10,
            budgetRemainingPct: errorBudget(months.get(m.id)!, m.sloTarget).remainingPct,
          },
        };
        for (const target of targets) queued.push({ target, event });
      }
      return made;
    });

    // Alerts leave only after the new levels are committed.
    for (const a of queued) this.alerts.notify(a.target, a.event);
    return changes;
  }
}
