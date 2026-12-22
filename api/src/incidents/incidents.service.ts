import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import type { CreateIncidentUpdateDto } from './dto/create-incident-update.dto.js';
import { IncidentUpdate } from './incident-update.entity.js';
import { Incident } from './incident.entity.js';

@Injectable()
export class IncidentsService {
  constructor(
    @InjectRepository(Incident) private readonly incidents: Repository<Incident>,
    @InjectRepository(IncidentUpdate) private readonly updates: Repository<IncidentUpdate>,
  ) {}

  async addUpdate(incidentId: string, dto: CreateIncidentUpdateDto): Promise<IncidentUpdate> {
    if (!(await this.incidents.existsBy({ id: incidentId }))) {
      throw new NotFoundException('Incident not found');
    }
    return this.updates.save(this.updates.create({ incidentId, ...dto }));
  }

  async deleteUpdate(incidentId: string, updateId: string): Promise<void> {
    const { affected } = await this.updates.delete({ id: updateId, incidentId });
    if (!affected) throw new NotFoundException('Update not found');
  }

  /** Updates for many incidents, oldest first within each incident. */
  async updatesFor(incidentIds: string[]): Promise<Map<string, IncidentUpdate[]>> {
    const byIncident = new Map<string, IncidentUpdate[]>();
    if (incidentIds.length === 0) return byIncident;
    const rows = await this.updates.find({
      where: { incidentId: In(incidentIds) },
      order: { createdAt: 'ASC' },
    });
    for (const u of rows)
      byIncident.set(u.incidentId, [...(byIncident.get(u.incidentId) ?? []), u]);
    return byIncident;
  }
}
