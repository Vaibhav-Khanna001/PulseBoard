import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, IsNull, Repository } from 'typeorm';
import type { AlertEvent } from '../alerts/alert-message.js';
import { AlertOutboxService } from '../alerts/alert-outbox.service.js';
import { AlertsService } from '../alerts/alerts.service.js';
import type { AlertEventGroup } from '../channels/notification-channel.entity.js';
import { Incident } from '../incidents/incident.entity.js';
import { checkDuration, checksTotal } from '../metrics/metrics.js';
import { publish } from '../events/live-event.js';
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
    private readonly outbox: AlertOutboxService,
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
   * If an incident opened or resolved, an alert for each of the monitor's
   * channels goes into the outbox in the same transaction: it exists exactly
   * when the change committed, and is sent afterwards, so a slow webhook never
   * holds the row lock.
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
      const alerts: { group: AlertEventGroup; event: AlertEvent }[] = [];
      const queue = (group: AlertEventGroup, event: AlertEvent) => alerts.push({ group, event });

      const { certExpiresAt, ...result } = outcome;
      const check = await em.save(em.create(CheckResult, { monitorId, ...result }));
      const now = check.checkedAt;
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
        queue('incident', this.alertEvent('incident.opened', locked, cause, now, null));
      } else if (next.incident === 'RESOLVE') {
        const open = await em.findOneBy(Incident, { monitorId, resolvedAt: IsNull() });
        await em.update(
          Incident,
          { monitorId, resolvedAt: IsNull() },
          { resolvedAt: check.checkedAt },
        );
        if (open) {
          const { cause, startedAt } = open;
          queue('incident', this.alertEvent('incident.resolved', locked, cause, startedAt, now));
        }
      }

      // Slow, not down: a separate kind of alert that channels can opt out of.
      if (next.status === 'DEGRADED' && locked.status !== 'DEGRADED') {
        const cause = `responses took ${outcome.responseTimeMs} ms, over ${locked.degradedThresholdMs} ms`;
        queue('degraded', this.alertEvent('degraded.started', locked, cause, now, null));
      } else if (locked.status === 'DEGRADED' && next.status === 'UP') {
        queue('degraded', this.alertEvent('degraded.resolved', locked, null, now, now));
      }

      // Delivered on commit, to the API process that serves browsers (it may be another one).
      await publish(em, {
        type: 'check',
        monitorId,
        name: locked.name,
        status: next.status,
        ...(next.status !== locked.status && { previousStatus: locked.status }),
      });

      let queued = 0;
      for (const a of alerts) queued += await this.outbox.enqueue(em, monitorId, a.group, a.event);
      return { check, queued };
    });

    if (!recorded) return null;
    // Committed: send the alerts now rather than at the dispatcher's next tick.
    if (recorded.queued > 0) this.outbox.kick();
    return recorded.check;
  }

  private alertEvent(
    type: AlertEvent['type'],
    monitor: Monitor,
    cause: string | null,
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
