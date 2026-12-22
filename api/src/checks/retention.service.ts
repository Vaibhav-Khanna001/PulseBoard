import { Injectable, Logger } from '@nestjs/common';
import type { OnApplicationBootstrap } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { DataSource } from 'typeorm';

/** Check results older than this are deleted; incidents are kept. */
export const RETENTION_DAYS = 30;

/**
 * Keeps check_results from growing forever. Runs at start-up and then hourly,
 * rather than at a fixed time of night, because a free host that sleeps when
 * idle would miss a nightly run. Several replicas running it at once is harmless.
 */
@Injectable()
export class RetentionService implements OnApplicationBootstrap {
  private readonly logger = new Logger(RetentionService.name);

  constructor(private readonly dataSource: DataSource) {}

  onApplicationBootstrap(): void {
    void this.purgeAndLog();
  }

  @Interval(60 * 60 * 1000)
  async purgeAndLog(): Promise<void> {
    try {
      const deleted = await this.purge();
      if (deleted > 0)
        this.logger.log(`Deleted ${deleted} check results older than ${RETENTION_DAYS} days`);
    } catch (err) {
      this.logger.error(`Retention cleanup failed: ${String(err)}`);
    }
  }

  /** Deletes old check results and returns how many were deleted. */
  async purge(): Promise<number> {
    // TypeORM's Postgres driver returns [rows, affectedCount] for DELETE.
    const [, deleted] = (await this.dataSource.query(
      'DELETE FROM check_results WHERE checked_at < now() - make_interval(days => $1)',
      [RETENTION_DAYS],
    )) as [unknown[], number];
    return deleted;
  }
}
