import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, IsNull, Repository } from 'typeorm';
import type { AlertEvent } from '../alerts/alert-message.js';
import { AlertsService } from '../alerts/alerts.service.js';
import type { DeliveryTarget } from '../alerts/alerts.service.js';
import { ChannelsService } from '../channels/channels.service.js';
import { Incident } from '../incidents/incident.entity.js';
import { checkDuration, checksTotal } from '../metrics/metrics.js';
import { Monitor } from '../monitors/monitor.entity.js';
import { CheckResult } from './check-result.entity.js';
import { CheckerService } from './checker.service.js';
import { evaluateTransition } from './transition.js';

@Injectable()
export class CheckRunnerService {
  constructor(
    @InjectRepository(Monitor) private readonly monitors: Repository<Monitor>,
    private readonly checker: CheckerService,
    private readonly dataSource: DataSource,
    private readonly alerts: AlertsService,
  ) {}

  /**
   * Checks one monitor and records the outcome.
   *
   * The HTTP call happens first, with no transaction open: a slow endpoint must
   * never hold a database lock. The result is then written in one short
   * transaction with the monitor row locked, so the check result, the status
   * change and the incident are saved together, and two checks of the same
   * monitor finishing at once cannot both open an incident.
   *
   * If an incident opened or resolved, an alert to each of the monitor's channels
   * is queued only after the transaction commits, so an alert can never announce a
   * change that was rolled back, and a slow webhook never holds the row lock.
   *
   * Returns null if the monitor was deleted in the meantime.
   */
  async runAndRecord(monitorId: string): Promise<CheckResult | null> {
    const monitor = await this.monitors.findOneBy({ id: monitorId });
    if (!monitor) return null;

    const stopTimer = checkDuration.startTimer();
    const outcome = await this.checker.check(monitor);
    stopTimer();
    checksTotal.inc({ result: outcome.isUp ? 'up' : 'down' });

    const recorded = await this.dataSource.transaction(async (em) => {
      const locked = await em.findOne(Monitor, {
        where: { id: monitorId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!locked) return null;
      let alert: AlertEvent | null = null;

      const { certExpiresAt, ...result } = outcome;
      const check = await em.save(em.create(CheckResult, { monitorId, ...result }));
      const slow =
        locked.degradedThresholdMs !== null &&
        outcome.responseTimeMs !== null &&
        outcome.responseTimeMs > locked.degradedThresholdMs;
      const next = evaluateTransition(locked, outcome.isUp, slow);

      await em.update(Monitor, monitorId, {
        status: next.status,
        consecutiveFailures: next.consecutiveFailures,
        consecutiveSlow: next.consecutiveSlow,
        lastCheckedAt: check.checkedAt,
        lastResponseTimeMs: outcome.responseTimeMs,
        // TLS checks report the certificate's expiry, shown on the monitor's page.
        ...(certExpiresAt && { certExpiresAt }),
      });

      if (next.incident === 'OPEN') {
        const cause = outcome.error ?? 'Check failed';
        await em.insert(Incident, { monitorId, startedAt: check.checkedAt, cause });
        alert = this.alertEvent('incident.opened', locked, cause, check.checkedAt, null);
      } else if (next.incident === 'RESOLVE') {
        const open = await em.findOneBy(Incident, { monitorId, resolvedAt: IsNull() });
        await em.update(
          Incident,
          { monitorId, resolvedAt: IsNull() },
          { resolvedAt: check.checkedAt },
        );
        if (open) {
          const { cause, startedAt } = open;
          alert = this.alertEvent('incident.resolved', locked, cause, startedAt, check.checkedAt);
        }
      }

      const targets: DeliveryTarget[] = alert
        ? await ChannelsService.targetsFor(em, monitorId, 'incident')
        : [];
      return { check, alert, targets };
    });

    if (!recorded) return null;
    // The transaction has committed: now it is safe to tell the outside world.
    for (const target of recorded.targets) this.alerts.notify(target, recorded.alert!);
    return recorded.check;
  }

  private alertEvent(
    type: AlertEvent['type'],
    monitor: Monitor,
    cause: string,
    startedAt: Date,
    resolvedAt: Date | null,
  ): AlertEvent {
    return {
      type,
      monitor: { id: monitor.id, name: monitor.name, url: monitor.url },
      cause,
      startedAt,
      resolvedAt,
      link: this.alerts.linkFor(monitor.id),
    };
  }
}
