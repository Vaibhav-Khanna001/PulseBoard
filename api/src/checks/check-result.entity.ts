import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { Relation } from 'typeorm';
import { ApiHideProperty, ApiProperty } from '@nestjs/swagger';
import { Monitor } from '../monitors/monitor.entity.js';

@Entity('check_results')
// Serves every stats query and the "last N checks per monitor" LATERAL query.
@Index('idx_check_results_monitor_time', ['monitorId', 'checkedAt'])
export class CheckResult {
  /** bigserial: the pg driver returns bigint as a string. */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: string;

  @Column({ type: 'uuid' })
  monitorId: string;

  @ApiHideProperty()
  @ManyToOne(() => Monitor, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'monitor_id' })
  monitor?: Relation<Monitor>;

  @CreateDateColumn({ type: 'timestamptz' })
  checkedAt: Date;

  @Column({ type: 'boolean' })
  isUp: boolean;

  /** null when no response arrived (timeout, DNS or connection error). */
  @Column({ type: 'int', nullable: true })
  @ApiProperty({ type: 'integer', nullable: true })
  statusCode: number | null;

  /** Time to response headers; null when no response arrived. */
  @Column({ type: 'int', nullable: true })
  @ApiProperty({ type: 'integer', nullable: true })
  responseTimeMs: number | null;

  @Column({ type: 'text', nullable: true })
  error: string | null;
}
