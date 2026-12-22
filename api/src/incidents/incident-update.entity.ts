import { ApiHideProperty, ApiProperty } from '@nestjs/swagger';
import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { Relation } from 'typeorm';
import { Incident } from './incident.entity.js';

/** What the team says about an incident, in the words status pages use. */
export const INCIDENT_UPDATE_STATUSES = [
  'INVESTIGATING',
  'IDENTIFIED',
  'MONITORING',
  'RESOLVED',
] as const;
export type IncidentUpdateStatus = (typeof INCIDENT_UPDATE_STATUSES)[number];
export const INCIDENT_UPDATE_MAX_LENGTH = 2000;

/**
 * A message posted on an incident: the human side of the timeline. Incidents
 * still open and resolve from checks alone; an update only communicates.
 */
@Entity('incident_updates')
@Index('idx_incident_updates_incident', ['incidentId', 'createdAt'])
@Check(
  'chk_incident_updates_status',
  `"status" IN (${INCIDENT_UPDATE_STATUSES.map((s) => `'${s}'`).join(', ')})`,
)
@Check(
  'chk_incident_updates_message',
  `char_length("message") BETWEEN 1 AND ${INCIDENT_UPDATE_MAX_LENGTH}`,
)
export class IncidentUpdate {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  incidentId: string;

  @ApiHideProperty()
  @ManyToOne(() => Incident, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'incident_id' })
  incident?: Relation<Incident>;

  @Column({ type: 'varchar', length: 13 })
  @ApiProperty({ enum: INCIDENT_UPDATE_STATUSES })
  status: IncidentUpdateStatus;

  @Column({ type: 'text' })
  message: string;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
