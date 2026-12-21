import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, IsNull, Repository } from 'typeorm';
import { Incident } from '../incidents/incident.entity.js';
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
   * Returns null if the monitor was deleted in the meantime.
   */
  async runAndRecord(monitorId: string): Promise<CheckResult | null> {
    const monitor = await this.monitors.findOneBy({ id: monitorId });
    if (!monitor) return null;

    const outcome = await this.checker.check(monitor);

    return this.dataSource.transaction(async (em) => {
      const locked = await em.findOne(Monitor, {
        where: { id: monitorId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!locked) return null;

      const check = await em.save(em.create(CheckResult, { monitorId, ...outcome }));
      const next = evaluateTransition(locked, outcome.isUp);

      await em.update(Monitor, monitorId, {
        status: next.status,
        consecutiveFailures: next.consecutiveFailures,
        lastCheckedAt: check.checkedAt,
        lastResponseTimeMs: outcome.responseTimeMs,
      });

      if (next.incident === 'OPEN') {
        await em.insert(Incident, {
          monitorId,
          startedAt: check.checkedAt,
          cause: outcome.error ?? 'Check failed',
        });
      } else if (next.incident === 'RESOLVE') {
        await em.update(
          Incident,
          { monitorId, resolvedAt: IsNull() },
          { resolvedAt: check.checkedAt },
        );
      }

      return check;
    });
  }
}
