import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, MoreThan, Repository } from 'typeorm';
import { Monitor } from '../monitors/monitor.entity.js';
import type { CreateMaintenanceDto } from './dto/create-maintenance.dto.js';
import { MAINTENANCE_MAX_DAYS, MaintenanceWindow } from './maintenance-window.entity.js';

/** SQL: the monitor `m` is inside a maintenance window right now. */
export const IN_MAINTENANCE_SQL = `EXISTS (
  SELECT 1 FROM maintenance_window_monitors wm
    JOIN maintenance_windows w ON w.id = wm.maintenance_window_id
   WHERE wm.monitor_id = m.id AND w.starts_at <= now() AND now() < w.ends_at)`;

const DAY_MS = 86_400_000;
/** Ended windows stay listed this long, so the status page can say what happened. */
const RECENT_DAYS = 7;

/** Only id and name: a monitor row also holds secrets such as its webhook URL. */
function withMonitorNames(w: MaintenanceWindow): MaintenanceWindow {
  return { ...w, monitors: w.monitors.map(({ id, name }) => ({ id, name }) as Monitor) };
}

@Injectable()
export class MaintenanceService {
  private readonly logger = new Logger(MaintenanceService.name);

  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(MaintenanceWindow) private readonly windows: Repository<MaintenanceWindow>,
  ) {}

  /** Windows that are upcoming, in progress, or ended in the last 7 days; soonest first. */
  async list(): Promise<MaintenanceWindow[]> {
    const windows = await this.windows.find({
      where: { endsAt: MoreThan(new Date(Date.now() - RECENT_DAYS * DAY_MS)) },
      relations: { monitors: true },
      order: { startsAt: 'ASC', monitors: { name: 'ASC' } },
    });
    return windows.map(withMonitorNames);
  }

  async create(dto: CreateMaintenanceDto): Promise<MaintenanceWindow> {
    const startsAt = new Date(dto.startsAt);
    const endsAt = new Date(dto.endsAt);
    if (endsAt <= startsAt) throw new BadRequestException('endsAt must be after startsAt');
    if (endsAt.getTime() <= Date.now())
      throw new BadRequestException('endsAt must be in the future');
    if (endsAt.getTime() - startsAt.getTime() > MAINTENANCE_MAX_DAYS * DAY_MS) {
      throw new BadRequestException(`A window can last at most ${MAINTENANCE_MAX_DAYS} days`);
    }
    const monitors = await this.dataSource
      .getRepository(Monitor)
      .find({ where: { id: In(dto.monitorIds) }, select: { id: true, name: true } });
    if (monitors.length !== dto.monitorIds.length) {
      throw new BadRequestException('monitorIds contains an unknown monitor');
    }
    const saved = await this.windows.save(
      this.windows.create({ title: dto.title, startsAt, endsAt, monitors }),
    );
    await this.sync();
    return withMonitorNames(saved);
  }

  /** Deleting a window in progress ends it now. */
  async remove(id: string): Promise<void> {
    const { affected } = await this.windows.delete({ id });
    if (!affected) throw new NotFoundException('Maintenance window not found');
    await this.sync();
  }

  @Interval(15_000)
  async syncAndLog(): Promise<void> {
    try {
      await this.sync();
    } catch (err) {
      this.logger.error(`Maintenance sync failed: ${String(err)}`);
    }
  }

  /**
   * Moves monitors into MAINTENANCE when a window starts and back out when it
   * ends. Checks stop at the window's exact start (claimDue skips monitors in a
   * window); this only updates the status shown, within 15 s. Leaving
   * maintenance, a monitor with an incident still open goes back to DOWN, so
   * the next successful check resolves it; otherwise it starts over as PENDING.
   * Idempotent, so every replica can run it.
   */
  async sync(): Promise<void> {
    await this.dataSource.query(
      `UPDATE monitors m SET status = 'MAINTENANCE', consecutive_failures = 0, consecutive_slow = 0
        WHERE m.is_active AND m.status <> 'MAINTENANCE' AND ${IN_MAINTENANCE_SQL}`,
    );
    await this.dataSource.query(
      `UPDATE monitors m
          SET status = CASE WHEN EXISTS (SELECT 1 FROM incidents i
                                          WHERE i.monitor_id = m.id AND i.resolved_at IS NULL)
                            THEN 'DOWN' ELSE 'PENDING' END::monitor_status,
              next_check_at = now()
        WHERE m.status = 'MAINTENANCE' AND NOT ${IN_MAINTENANCE_SQL}`,
    );
  }
}
