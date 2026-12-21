import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { MonitorsService } from '../monitors/monitors.service.js';
import { CheckRunnerService } from './check-runner.service.js';

/** How often the scheduler looks for due monitors. */
export const TICK_MS = 5_000;
/** Most monitors one replica claims per tick. */
export const BATCH_SIZE = 50;

/**
 * No timer per monitor: every tick asks PostgreSQL which monitors are due and
 * claims them (see MonitorsService.claimDue). The schedule therefore survives
 * restarts, and any number of replicas can run this side by side.
 */
@Injectable()
export class SchedulerService {
  private readonly logger = new Logger(SchedulerService.name);
  private running = false;

  constructor(
    private readonly monitors: MonitorsService,
    private readonly runner: CheckRunnerService,
  ) {}

  @Interval(TICK_MS)
  async tick(): Promise<void> {
    // Skip this tick if the previous batch is still running (e.g. slow endpoints).
    if (this.running) return;
    this.running = true;
    try {
      const ids = await this.monitors.claimDue(BATCH_SIZE);
      if (ids.length === 0) return;

      // Checks run concurrently; allSettled means one failure never affects the others.
      const results = await Promise.allSettled(ids.map((id) => this.runner.runAndRecord(id)));
      results.forEach((result, i) => {
        if (result.status === 'rejected') {
          this.logger.error(`Recording check for monitor ${ids[i]} failed: ${String(result.reason)}`);
        }
      });
      this.logger.debug(`Checked ${ids.length} monitor(s)`);
    } catch (err) {
      // A failed tick (e.g. database briefly unavailable) must not crash the app.
      this.logger.error(`Scheduler tick failed: ${String(err)}`);
    } finally {
      this.running = false;
    }
  }
}
