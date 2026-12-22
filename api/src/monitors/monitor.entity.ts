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
  DNS_RECORD_TYPES,
  MONITOR_LIMITS as L,
  MONITOR_METHODS,
  MONITOR_STATUSES,
  MONITOR_TYPES,
} from './monitor.types.js';
import type { DnsRecordType, MonitorMethod, MonitorStatus, MonitorType } from './monitor.types.js';
import { SLO_ALERT_LEVELS, SLO_LIMITS } from '../slo/slo.js';
import type { SloAlertLevel } from '../slo/slo.js';

@Entity('monitors')
// The scheduler's queue: "active monitors whose next_check_at has passed".
@Index('idx_monitors_due', ['nextCheckAt'], { where: '"is_active" = true' })
// Defence in depth: the database rejects bad values even if a code path skips DTO validation.
@Check('chk_monitors_method', `"method" IN ('GET', 'HEAD')`)
@Check('chk_monitors_type', `"type" IN (${MONITOR_TYPES.map((t) => `'${t}'`).join(', ')})`)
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
@Check(
  'chk_monitors_degraded',
  `"degraded_threshold_ms" BETWEEN ${L.degradedThresholdMs.min} AND ${L.degradedThresholdMs.max}`,
)
@Check('chk_monitors_slo', `"slo_target" BETWEEN ${SLO_LIMITS.min} AND ${SLO_LIMITS.max}`)
@Check(
  'chk_monitors_slo_alert',
  `"slo_alert_level" IN (${SLO_ALERT_LEVELS.map((l) => `'${l}'`).join(', ')})`,
)
export class Monitor {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: L.nameMaxLength })
  name: string;

  @ApiProperty({ enum: MONITOR_TYPES })
  @Column({ type: 'varchar', length: 10, default: 'HTTP' })
  type: MonitorType;

  /** The target: a URL, `host:port` (TCP) or a hostname (DNS); empty for HEARTBEAT. */
  @Column({ type: 'text' })
  url: string;

  /** Optional section on the dashboard and status page, e.g. "Payments". */
  @Column({ type: 'varchar', length: L.groupMaxLength, nullable: true })
  @ApiProperty({ type: 'string', nullable: true })
  groupName: string | null;

  /** KEYWORD: text the response body must contain. */
  @Column({ type: 'varchar', length: L.keywordMaxLength, nullable: true })
  @ApiProperty({ type: 'string', nullable: true })
  keyword: string | null;

  /** JSON: dotted path into the response, e.g. `status.indicator` or `items.0.state`. */
  @Column({ type: 'varchar', length: 200, nullable: true })
  @ApiProperty({ type: 'string', nullable: true })
  jsonPath: string | null;

  /** JSON: the value expected at jsonPath, compared as text. */
  @Column({ type: 'varchar', length: 200, nullable: true })
  @ApiProperty({ type: 'string', nullable: true })
  jsonExpected: string | null;

  /** DNS: the record type to resolve. */
  @ApiProperty({ enum: DNS_RECORD_TYPES, nullable: true })
  @Column({ type: 'varchar', length: 5, nullable: true })
  dnsRecordType: DnsRecordType | null;

  /** DNS: when set, one of the answers must equal this. */
  @Column({ type: 'varchar', length: 255, nullable: true })
  @ApiProperty({ type: 'string', nullable: true })
  dnsExpected: string | null;

  /** TLS: down when the certificate expires in fewer days than this. */
  @Column({ type: 'int', nullable: true })
  @ApiProperty({ type: 'integer', nullable: true })
  tlsMinDays: number | null;

  /** TLS: the certificate's expiry, from the latest check. */
  @Column({ type: 'timestamptz', nullable: true })
  certExpiresAt: Date | null;

  /**
   * HEARTBEAT: the secret in the ping URL (/api/heartbeat/<token>). Anyone holding it
   * can report the job as alive, so it is never in public responses; admins read it
   * from GET /api/monitors/:id/heartbeat.
   */
  @Column({ type: 'varchar', length: 64, nullable: true, unique: true })
  @ApiHideProperty()
  @Exclude({ toPlainOnly: true })
  heartbeatToken: string | null;

  /** HEARTBEAT: when the monitored job last called its ping URL. */
  @Column({ type: 'timestamptz', nullable: true })
  lastHeartbeatAt: Date | null;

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

  /**
   * A successful check slower than this counts as slow; `failureThreshold` slow
   * checks in a row make the monitor DEGRADED. null: never degraded.
   */
  @Column({ type: 'int', nullable: true })
  @ApiProperty({ type: 'integer', nullable: true })
  degradedThresholdMs: number | null;

  @Column({ type: 'int', default: 0 })
  @ApiProperty({ type: 'integer' })
  consecutiveSlow: number;

  /** Availability objective in percent over 30 days, e.g. 99.9. null: no SLO. */
  @Column({ type: 'double precision', nullable: true })
  @ApiProperty({ type: 'number', nullable: true, example: 99.9 })
  sloTarget: number | null;

  /** The burn-rate level last alerted on; the SLO job alerts when it changes. */
  @Column({ type: 'varchar', length: 6, default: 'NONE' })
  @ApiProperty({ enum: SLO_ALERT_LEVELS })
  sloAlertLevel: SloAlertLevel;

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
