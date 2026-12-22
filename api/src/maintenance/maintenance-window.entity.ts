import { ApiProperty } from '@nestjs/swagger';
import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  JoinTable,
  ManyToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { Relation } from 'typeorm';
import { Monitor } from '../monitors/monitor.entity.js';

export const MAINTENANCE_TITLE_MAX = 120;
export const MAINTENANCE_MAX_DAYS = 30;

/**
 * Planned work: from startsAt until endsAt the listed monitors are not
 * checked, show MAINTENANCE, and open no incidents or alerts.
 */
@Entity('maintenance_windows')
@Check('chk_maintenance_period', '"ends_at" > "starts_at"')
export class MaintenanceWindow {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: MAINTENANCE_TITLE_MAX })
  title: string;

  @Column({ type: 'timestamptz' })
  startsAt: Date;

  @Column({ type: 'timestamptz' })
  endsAt: Date;

  @ApiProperty({ type: () => [MaintenanceMonitorDto] })
  @ManyToMany(() => Monitor, { onDelete: 'CASCADE' })
  @JoinTable({
    name: 'maintenance_window_monitors',
    joinColumn: { name: 'maintenance_window_id' },
    inverseJoinColumn: { name: 'monitor_id' },
  })
  monitors: Relation<Monitor>[];

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}

/** How a window lists its monitors in responses. */
export class MaintenanceMonitorDto {
  id: string;
  name: string;
}
