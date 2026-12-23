import { Injectable, Logger } from '@nestjs/common';
import type { OnApplicationBootstrap } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { DataSource } from 'typeorm';
import { runsJobs } from '../app-role.js';

/** Raw check results are kept this long; longer ranges read the hourly roll-ups. */
export const RETENTION_DAYS = 7;
/** Hourly roll-ups are kept this long: the 90-day range and status bars, plus a margin. */
export const ROLLUP_RETENTION_DAYS = 100;

/**
 * Keeps check_results and check_rollups_hourly from growing forever. Runs at
 * start-up and then hourly, rather than at a fixed time of night, because a
 * free host that sleeps when idle would miss a nightly run. Several replicas
 * running it at once is harmless. Incidents are kept.
 */
@Injectable()
export class RetentionService implements OnApplicationBootstrap {
  private readonly logger = new Logger(RetentionService.name);

  constructor(private readonly dataSource: DataSource) {}

  onApplicationBootstrap(): void {
    if (runsJobs()) void this.purgeAndLog();
  }

  @Interval(60 * 60 * 1000)
  async purgeAndLog(): Promise<void> {
    try {
      const { checks, rollups } = await this.purge();
      if (checks > 0 || rollups > 0)
        this.logger.log(`Deleted ${checks} check results and ${rollups} hourly roll-ups`);
    } catch (err) {
      this.logger.error(`Retention cleanup failed: ${String(err)}`);
    }
  }

  /** Deletes expired rows and returns how many of each were deleted. */
  async purge(): Promise<{ checks: number; rollups: number }> {
    // TypeORM's Postgres driver returns [rows, affectedCount] for DELETE.
    // Raw checks go only once their hour is final in the roll-ups (every hour
    // before the newest rolled-up one), so a failed or late roll-up loses nothing.
    const [, checks] = (await this.dataSource.query(
      `DELETE FROM check_results
        WHERE checked_at < now() - make_interval(days => $1)
          AND checked_at < coalesce((SELECT max(hour) FROM check_rollups_hourly), '-infinity')`,
      [RETENTION_DAYS],
    )) as [unknown[], number];
    const [, rollups] = (await this.dataSource.query(
      'DELETE FROM check_rollups_hourly WHERE hour < now() - make_interval(days => $1)',
      [ROLLUP_RETENTION_DAYS],
    )) as [unknown[], number];
    return { checks, rollups };
  }
}
