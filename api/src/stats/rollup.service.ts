import { Injectable, Logger } from '@nestjs/common';
import type { OnApplicationBootstrap } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { DataSource } from 'typeorm';
import { runsJobs } from '../app-role.js';
import { HISTOGRAM_SQL } from './rollups.js';

/** Any number, unique to this job; held only for the length of one roll-up. */
const ROLLUP_LOCK = 91_502_026;

/**
 * Folds check_results into check_rollups_hourly. Each run recomputes every
 * hour from the newest rolled-up hour onwards, including the hour in
 * progress, and overwrites those rows: running it twice gives the same result,
 * and after a run every hour before the newest one is final. Replicas take
 * turns through a try-lock instead of upserting the same rows at once.
 */
@Injectable()
export class RollupService implements OnApplicationBootstrap {
  private readonly logger = new Logger(RollupService.name);

  constructor(private readonly dataSource: DataSource) {}

  onApplicationBootstrap(): void {
    if (runsJobs()) void this.rollUpAndLog();
  }

  @Interval(10 * 60 * 1000)
  async rollUpAndLog(): Promise<void> {
    try {
      await this.rollUp();
    } catch (err) {
      this.logger.error(`Roll-up failed: ${String(err)}`);
    }
  }

  /** Returns the number of hourly rows written, or null if another replica holds the lock. */
  rollUp(): Promise<number | null> {
    return this.dataSource.transaction(async (em) => {
      const [{ locked }] = (await em.query('SELECT pg_try_advisory_xact_lock($1) AS locked', [
        ROLLUP_LOCK,
      ])) as [{ locked: boolean }];
      if (!locked) return null;
      // date_trunc with an explicit zone: hours (and later days) are UTC whatever the session says.
      const written = (await em.query(
        `INSERT INTO check_rollups_hourly
                (monitor_id, hour, checks, up_checks, latency_sum_ms, latency_count, latency_histogram)
         SELECT monitor_id,
                date_trunc('hour', checked_at, 'UTC'),
                count(*)::int,
                count(*) FILTER (WHERE is_up)::int,
                coalesce(sum(response_time_ms) FILTER (WHERE is_up), 0),
                count(response_time_ms) FILTER (WHERE is_up)::int,
                ${HISTOGRAM_SQL}
           FROM check_results
          WHERE checked_at >= coalesce((SELECT max(hour) FROM check_rollups_hourly), '-infinity')
          GROUP BY 1, 2
         ON CONFLICT (monitor_id, hour) DO UPDATE
            SET checks = EXCLUDED.checks,
                up_checks = EXCLUDED.up_checks,
                latency_sum_ms = EXCLUDED.latency_sum_ms,
                latency_count = EXCLUDED.latency_count,
                latency_histogram = EXCLUDED.latency_histogram
         RETURNING 1`,
      )) as unknown[];
      return written.length;
    });
  }
}
