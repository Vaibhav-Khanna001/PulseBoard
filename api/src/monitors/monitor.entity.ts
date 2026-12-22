import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { ApiHideProperty, ApiProperty } from '@nestjs/swagger';
import { Exclude, Expose } from 'class-transformer';
import { ALERT_CHANNELS, detectChannel } from '../alerts/alert-message.js';
import type { AlertChannel } from '../alerts/alert-message.js';
import {
  MONITOR_LIMITS as L,
  MONITOR_METHODS,
  MONITOR_STATUSES,
} from './monitor.types.js';
import type { MonitorMethod, MonitorStatus } from './monitor.types.js';

@Entity('monitors')
// The scheduler's queue: "active monitors whose next_check_at has passed".
@Index('idx_monitors_due', ['nextCheckAt'], { where: '"is_active" = true' })
// Defence in depth: the database rejects bad values even if a code path skips DTO validation.
@Check('chk_monitors_method', `"method" IN ('GET', 'HEAD')`)
@Check(
  'chk_monitors_interval',
  `"interval_seconds" BETWEEN ${L.intervalSeconds.min} AND ${L.intervalSeconds.max}`,
)
@Check(
  'chk_monitors_timeout',
  `"timeout_ms" BETWEEN ${L.timeoutMs.min} AND ${L.timeoutMs.max}`,
)
@Check(
  'chk_monitors_threshold',
  `"failure_threshold" BETWEEN ${L.failureThreshold.min} AND ${L.failureThreshold.max}`,
)
export class Monitor {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: L.nameMaxLength })
  name: string;

  @Column({ type: 'text' })
  url: string;

  @ApiProperty({ enum: MONITOR_METHODS })
  @Column({ type: 'varchar', length: 4, default: 'GET' })
  method: MonitorMethod;

  @Column({ type: 'int', default: L.intervalSeconds.default })
  @ApiProperty({ type: 'integer' })
  intervalSeconds: number;

  @Column({ type: 'int', default: L.timeoutMs.default })
  @ApiProperty({ type: 'integer' })
  timeoutMs: number;

  /** null: any status below 400 counts as up. */
  @Column({ type: 'int', nullable: true })
  @ApiProperty({ type: 'integer', nullable: true })
  expectedStatus: number | null;

  /** Consecutive failed checks before the monitor is marked DOWN. */
  @Column({ type: 'int', default: L.failureThreshold.default })
  @ApiProperty({ type: 'integer' })
  failureThreshold: number;

  /** false: paused. */
  @Column({ type: 'boolean', default: true })
  isActive: boolean;

  /** Shown on the public status page. */
  @Column({ type: 'boolean', default: true })
  isPublic: boolean;

  @ApiProperty({ enum: MONITOR_STATUSES })
  @Column({
    type: 'enum',
    enum: MONITOR_STATUSES,
    enumName: 'monitor_status',
    default: 'PENDING',
  })
  status: MonitorStatus;

  @Column({ type: 'int', default: 0 })
  @ApiProperty({ type: 'integer' })
  consecutiveFailures: number;

  @Column({ type: 'timestamptz', default: () => 'now()' })
  nextCheckAt: Date;

  @Column({ type: 'timestamptz', nullable: true })
  lastCheckedAt: Date | null;

  @Column({ type: 'int', nullable: true })
  @ApiProperty({ type: 'integer', nullable: true })
  lastResponseTimeMs: number | null;

  /**
   * Where incident alerts are POSTed; null turns alerts off. Slack and Discord
   * webhook URLs contain a secret token, so the API never returns this field
   * (MonitorsController serializes with ClassSerializerInterceptor).
   */
  @Column({ type: 'text', nullable: true })
  @ApiHideProperty()
  @Exclude({ toPlainOnly: true })
  webhookUrl: string | null;

  @ApiProperty({
    enum: ALERT_CHANNELS,
    nullable: true,
    description: "Which kind of webhook receives this monitor's alerts; null when alerts are off.",
  })
  @Expose()
  get alertChannel(): AlertChannel | null {
    return this.webhookUrl ? detectChannel(this.webhookUrl) : null;
  }

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
