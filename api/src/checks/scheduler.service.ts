import { Injectable, Logger } from '@nestjs/common';
import type { OnApplicationShutdown } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { MonitorsService } from '../monitors/monitors.service.js';
import { CheckRunnerService } from './check-runner.service.js';

/** How often the scheduler looks for due monitors. */
export const TICK_MS = 5_000;
/** Most monitors one replica claims per tick. */
export const BATCH_SIZE = 50;
/** Most checks one replica runs at the same time. */
export const MAX_IN_FLIGHT = 200;

/**
 * No timer per monitor: every tick asks PostgreSQL which monitors are due and
 * claims them (see MonitorsService.claimDue). The schedule therefore survives
 * restarts, and any number of replicas can run this side by side.
 *
 * A tick starts its checks and returns without waiting for them, so one slow
 * endpoint (up to its 30 s timeout) never delays the checks of other monitors.
 */
@Injectable()
export class SchedulerService implements OnApplicationShutdown {
  private readonly logger = new Logger(SchedulerService.name);
  /** Checks started by this replica that have not finished yet, by monitor id. */
  private readonly inFlight = new Map<string, Promise<void>>();
  private claiming = false;

  constructor(
    private readonly monitors: MonitorsService,
    private readonly runner: CheckRunnerService,
  ) {}

  @Interval(TICK_MS)
  async tick(): Promise<void> {
    // Only the claim itself is serialised; the checks run in the background.
    if (this.claiming) return;
    this.claiming = true;
    try {
      const capacity = MAX_IN_FLIGHT - this.inFlight.size;
      if (capacity <= 0) {
        this.logger.warn(`${this.inFlight.size} checks still running; skipping this tick`);
        return;
      }

      const ids = await this.monitors.claimDue(Math.min(BATCH_SIZE, capacity));
      for (const id of ids) {
        // The previous check of this monitor is still running (the endpoint is slower
        // than the monitor's interval). Skip it rather than check it twice at once.
        if (this.inFlight.has(id)) continue;
        this.inFlight.set(id, this.run(id));
      }
    } catch (err) {
      // A failed claim (e.g. database briefly unavailable) must not crash the app.
      this.logger.error(`Scheduler tick failed: ${String(err)}`);
    } finally {
      this.claiming = false;
    }
  }

  /** Waits for running checks, so a deploy does not cut them off halfway. */
  async onApplicationShutdown(): Promise<void> {
    await Promise.allSettled(this.inFlight.values());
  }

  private async run(id: string): Promise<void> {
    try {
      await this.runner.runAndRecord(id);
    } catch (err) {
      this.logger.error(`Recording check for monitor ${id} failed: ${String(err)}`);
    } finally {
      this.inFlight.delete(id);
    }
  }
}
