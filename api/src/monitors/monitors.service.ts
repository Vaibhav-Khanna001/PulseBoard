import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, IsNull, Repository } from 'typeorm';
import { Incident } from '../incidents/incident.entity.js';
import { StatsService } from '../stats/stats.service.js';
import { CreateMonitorDto } from './dto/create-monitor.dto.js';
import { UpdateMonitorDto } from './dto/update-monitor.dto.js';
import { Monitor } from './monitor.entity.js';

/** How many recent results each dashboard card shows. */
const RECENT_CHECKS = 30;

export type MonitorListItem = Monitor & {
  /** null until the monitor has been checked in the last 24 hours. */
  uptime24h: number | null;
  /** Latest check results, oldest first. */
  recent: boolean[];
};

@Injectable()
export class MonitorsService {
  constructor(
    @InjectRepository(Monitor) private readonly monitors: Repository<Monitor>,
    private readonly dataSource: DataSource,
    private readonly stats: StatsService,
  ) {}

  /**
   * Every monitor with its 24h uptime and latest results, for the dashboard.
   * Three queries in total, however many monitors there are (no N+1).
   */
  async findAll(): Promise<MonitorListItem[]> {
    // name breaks ties between monitors created in the same instant (e.g. the demo seed).
    const monitors = await this.monitors.find({ order: { createdAt: 'ASC', name: 'ASC' } });
    const ids = monitors.map((m) => m.id);
    const [uptime, recent] = await Promise.all([
      this.stats.uptime24h(ids),
      this.stats.recentByMonitor(ids, RECENT_CHECKS),
    ]);
    return monitors.map((m) =>
      Object.assign(m, { uptime24h: uptime.get(m.id) ?? null, recent: recent.get(m.id) ?? [] }),
    );
  }

  async findOne(id: string): Promise<Monitor> {
    const monitor = await this.monitors.findOneBy({ id });
    if (!monitor) throw new NotFoundException('Monitor not found');
    return monitor;
  }

  create(dto: CreateMonitorDto): Promise<Monitor> {
    return this.monitors.save(this.monitors.create(dto));
  }

  /**
   * Partial update. `isActive` drives pause/resume, which also changes status,
   * so it runs in a transaction with the monitor row locked: a check finishing
   * at the same moment cannot overwrite the new state.
   */
  update(id: string, dto: UpdateMonitorDto): Promise<Monitor> {
    return this.dataSource.transaction(async (em) => {
      const monitor = await em.findOne(Monitor, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!monitor) throw new NotFoundException('Monitor not found');

      const { isActive, ...fields } = dto;
      Object.assign(monitor, fields);

      if (isActive === false && monitor.isActive) {
        // Pause: stop checking, and close any open incident (nobody is watching it any more).
        monitor.isActive = false;
        monitor.status = 'PAUSED';
        await em.update(
          Incident,
          { monitorId: id, resolvedAt: IsNull() },
          { resolvedAt: new Date() },
        );
      } else if (isActive === true && !monitor.isActive) {
        // Resume: start fresh and check straight away.
        monitor.isActive = true;
        monitor.status = 'PENDING';
        monitor.consecutiveFailures = 0;
        monitor.nextCheckAt = new Date();
      }

      return em.save(monitor);
    });
  }

  /**
   * Atomically claims up to `limit` monitors that are due for a check and pushes
   * their next_check_at forward by their interval, in one statement.
   *
   * FOR UPDATE SKIP LOCKED makes this safe with many API replicas: a row another
   * replica is claiming right now is skipped instead of waited on, so every due
   * monitor is handed to exactly one caller. No Redis or queue is needed, and the
   * schedule survives restarts because it lives in the database.
   */
  async claimDue(limit: number): Promise<string[]> {
    // For UPDATE statements TypeORM's Postgres driver returns [rows, affectedCount].
    const [rows] = (await this.dataSource.query(
      `UPDATE monitors m
          SET next_check_at = now() + make_interval(secs => m.interval_seconds)
        WHERE m.id IN (
              SELECT id FROM monitors
               WHERE is_active AND next_check_at <= now()
               ORDER BY next_check_at
               LIMIT $1
               FOR UPDATE SKIP LOCKED)
    RETURNING m.id`,
      [limit],
    )) as [{ id: string }[], number];
    return rows.map((r) => r.id);
  }

  async remove(id: string): Promise<void> {
    // Check results and incidents go with it (ON DELETE CASCADE).
    const result = await this.monitors.delete({ id });
    if (!result.affected) throw new NotFoundException('Monitor not found');
  }
}
