import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, IsNull, Repository } from 'typeorm';
import { Incident } from '../incidents/incident.entity.js';
import { CreateMonitorDto } from './dto/create-monitor.dto.js';
import { UpdateMonitorDto } from './dto/update-monitor.dto.js';
import { Monitor } from './monitor.entity.js';

@Injectable()
export class MonitorsService {
  constructor(
    @InjectRepository(Monitor) private readonly monitors: Repository<Monitor>,
    private readonly dataSource: DataSource,
  ) {}

  findAll(): Promise<Monitor[]> {
    return this.monitors.find({ order: { createdAt: 'ASC' } });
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

  async remove(id: string): Promise<void> {
    // Check results and incidents go with it (ON DELETE CASCADE).
    const result = await this.monitors.delete({ id });
    if (!result.affected) throw new NotFoundException('Monitor not found');
  }
}
