import { randomBytes } from 'node:crypto';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, IsNull, Repository } from 'typeorm';
import { ChannelsService } from '../channels/channels.service.js';
import { Incident } from '../incidents/incident.entity.js';
import { IN_MAINTENANCE_SQL } from '../maintenance/maintenance.service.js';
import { StatsService } from '../stats/stats.service.js';
import { CreateMonitorDto } from './dto/create-monitor.dto.js';
import type { MonitorListItemDto } from './dto/monitor-list-item.dto.js';
import { UpdateMonitorDto } from './dto/update-monitor.dto.js';
import { applyTypeDefaults, monitorConfigErrors } from './monitor-config.js';
import { Monitor } from './monitor.entity.js';

/** How many recent results each dashboard card shows. */
const RECENT_CHECKS = 30;
/** Responses list each monitor's alert channels. */
const WITH_CHANNELS = { channels: true } as const;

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
  async findAll(): Promise<MonitorListItemDto[]> {
    // name breaks ties between monitors created in the same instant (e.g. the demo seed).
    const monitors = await this.monitors.find({
      relations: WITH_CHANNELS,
      order: { createdAt: 'ASC', name: 'ASC' },
    });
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
    const monitor = await this.monitors.findOne({ where: { id }, relations: WITH_CHANNELS });
    if (!monitor) throw new NotFoundException('Monitor not found');
    return monitor;
  }

  async create(dto: CreateMonitorDto): Promise<Monitor> {
    const { channelIds, ...fields } = dto;
    const monitor = this.monitors.create({ type: 'HTTP', ...sent(fields) });
    prepare(monitor);
    monitor.channels = await ChannelsService.resolve(this.dataSource.manager, channelIds ?? []);
    return this.monitors.save(monitor);
  }

  /** HEARTBEAT: the ping URL's secret, for admins setting up the monitored job. */
  async heartbeatToken(id: string): Promise<string> {
    const monitor = await this.findOne(id);
    if (monitor.type !== 'HEARTBEAT' || !monitor.heartbeatToken) {
      throw new NotFoundException('Not a heartbeat monitor');
    }
    return monitor.heartbeatToken;
  }

  /**
   * A ping from a monitored job. A monitor that is not UP is checked at once,
   * so recovery shows within seconds instead of at the next interval.
   * Returns false for an unknown token.
   */
  async recordHeartbeat(token: string): Promise<boolean> {
    const [rows] = (await this.dataSource.query(
      `UPDATE monitors
          SET last_heartbeat_at = now(),
              next_check_at = CASE WHEN status <> 'UP' THEN now() ELSE next_check_at END
        WHERE heartbeat_token = $1 AND type = 'HEARTBEAT'
    RETURNING id`,
      [token],
    )) as [{ id: string }[], number];
    return rows.length > 0;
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

      const { isActive, channelIds, ...fields } = dto;
      Object.assign(monitor, sent(fields));
      prepare(monitor);
      if (channelIds) monitor.channels = await ChannelsService.resolve(em, channelIds);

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
        monitor.consecutiveSlow = 0;
        monitor.nextCheckAt = new Date();
      }

      await em.save(monitor);
      return em.findOneOrFail(Monitor, { where: { id }, relations: WITH_CHANNELS });
    });
  }

  /**
   * Atomically claims up to `limit` monitors that are due for a check and pushes
   * their next_check_at forward by their interval, in one statement.
   *
   * The next check is scheduled from when this one was due, not from when it was
   * claimed. Counting from the claim made every check wait for the following tick,
   * so a 60 s monitor was checked every 65 s (found by bench/benchmark.sh). A monitor
   * more than one interval behind (the workers were down) skips ahead to now plus
   * its interval instead of firing a burst of catch-up checks.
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
          SET next_check_at = CASE
                WHEN m.next_check_at + make_interval(secs => m.interval_seconds) > now()
                THEN m.next_check_at + make_interval(secs => m.interval_seconds)
                ELSE now() + make_interval(secs => m.interval_seconds)
              END
        WHERE m.id IN (
              SELECT id FROM monitors m
               WHERE is_active AND next_check_at <= now() AND NOT ${IN_MAINTENANCE_SQL}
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

/** Applies type defaults, validates the merged settings (400 if invalid), manages the heartbeat token. */
function prepare(monitor: Monitor): void {
  applyTypeDefaults(monitor);
  const errors = monitorConfigErrors(monitor);
  if (errors.length) throw new BadRequestException(errors);
  monitor.heartbeatToken =
    monitor.type === 'HEARTBEAT'
      ? (monitor.heartbeatToken ?? randomBytes(24).toString('base64url'))
      : null;
}

/**
 * Only the fields the client sent. Validated DTOs are class instances whose unsent
 * optional fields exist as undefined; merging those would blank the saved values.
 */
function sent<T extends object>(dto: T): Partial<T> {
  return Object.fromEntries(Object.entries(dto).filter(([, v]) => v !== undefined)) as Partial<T>;
}
