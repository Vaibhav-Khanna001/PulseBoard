import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import type { Relation } from 'typeorm';
import { ApiHideProperty } from '@nestjs/swagger';
import { Monitor } from '../monitors/monitor.entity.js';

@Entity('incidents')
// The database guarantees at most one open incident per monitor, even under concurrent checks.
@Index('uq_open_incident', ['monitorId'], { unique: true, where: '"resolved_at" IS NULL' })
// Serves the incident history query and the foreign key's cascade deletes.
@Index('idx_incidents_monitor_started', ['monitorId', 'startedAt'])
// Serves the public incident history, newest first across monitors.
@Index('idx_incidents_started', ['startedAt'])
export class Incident {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  monitorId: string;

  @ApiHideProperty()
  @ManyToOne(() => Monitor, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'monitor_id' })
  monitor?: Relation<Monitor>;

  @Column({ type: 'timestamptz' })
  startedAt: Date;

  /** null: the incident is ongoing. */
  @Column({ type: 'timestamptz', nullable: true })
  resolvedAt: Date | null;

  @Column({ type: 'text' })
  cause: string;
}
