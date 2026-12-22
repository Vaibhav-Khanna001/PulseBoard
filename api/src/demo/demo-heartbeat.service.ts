import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { DataSource } from 'typeorm';
import { Monitor } from '../monitors/monitor.entity.js';
import { MonitorsService } from '../monitors/monitors.service.js';
import { DEMO_HEARTBEAT_NAME } from './demo-catalog.js';

/**
 * Plays the part of a cron job that pings its heartbeat every 45 s, except for the
 * first 3 minutes of every half hour, so the demo shows a missed heartbeat opening
 * an incident and the next ping resolving it.
 */
@Injectable()
export class DemoHeartbeatService {
  private readonly logger = new Logger(DemoHeartbeatService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly monitors: MonitorsService,
  ) {}

  /** Pure, for the test: whether the simulated job is "broken" at this moment. */
  static isOutage(now: Date): boolean {
    return now.getUTCMinutes() % 30 < 3;
  }

  @Interval(45_000)
  async ping(): Promise<void> {
    if (DemoHeartbeatService.isOutage(new Date())) return;
    try {
      const monitor = await this.dataSource
        .getRepository(Monitor)
        .findOneBy({ name: DEMO_HEARTBEAT_NAME, type: 'HEARTBEAT' });
      if (monitor?.heartbeatToken) await this.monitors.recordHeartbeat(monitor.heartbeatToken);
    } catch (err) {
      this.logger.warn(`Demo heartbeat failed: ${String(err)}`);
    }
  }
}
