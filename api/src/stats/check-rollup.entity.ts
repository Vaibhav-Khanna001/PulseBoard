import { Column, Entity, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import type { Relation } from 'typeorm';
import { Monitor } from '../monitors/monitor.entity.js';

/**
 * One row per monitor per hour, built from check_results before they expire.
 * Sums (not averages) and histogram counts, so hours add up exactly to any
 * longer window: the 30- and 90-day stats read these rows, never raw checks.
 */
@Entity('check_rollups_hourly')
export class CheckRollup {
  @PrimaryColumn({ type: 'uuid' })
  monitorId: string;

  /** Start of the hour (UTC). */
  @PrimaryColumn({ type: 'timestamptz' })
  hour: Date;

  @ManyToOne(() => Monitor, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'monitor_id' })
  monitor?: Relation<Monitor>;

  @Column({ type: 'int' })
  checks: number;

  @Column({ type: 'int' })
  upChecks: number;

  /** Sum and count of successful checks' response times, for the average. */
  @Column({ type: 'bigint' })
  latencySumMs: string;

  @Column({ type: 'int' })
  latencyCount: number;

  /** Successful checks per latency bucket; bounds in LATENCY_BUCKETS_MS (rollups.ts). */
  @Column({ type: 'int', array: true })
  latencyHistogram: number[];
}
