import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { Relation } from 'typeorm';
import { NotificationChannel } from '../channels/notification-channel.entity.js';

/**
 * One alert waiting for, or done with, delivery to one channel. Rows are written
 * in the same transaction as the change they announce, so an alert exists if and
 * only if its change committed, and it survives a crash until it is delivered.
 */
@Entity('alert_outbox')
// The dispatcher's queue: undelivered rows whose next attempt is due.
@Index('idx_alert_outbox_due', ['nextAttemptAt'], {
  where: '"delivered_at" IS NULL AND "failed_at" IS NULL',
})
export class AlertOutbox {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: string;

  @ManyToOne(() => NotificationChannel, { onDelete: 'CASCADE' })
  channel: Relation<NotificationChannel>;

  @Column({ type: 'uuid' })
  channelId: string;

  /** The AlertEvent, as JSON. */
  @Column({ type: 'jsonb' })
  event: Record<string, unknown>;

  @Column({ type: 'int', default: 0 })
  attempts: number;

  @Column({ type: 'timestamptz', default: () => 'now()' })
  nextAttemptAt: Date;

  @Column({ type: 'timestamptz', nullable: true })
  deliveredAt: Date | null;

  /** Set when delivery gave up: a permanent error, or out of attempts. */
  @Column({ type: 'timestamptz', nullable: true })
  failedAt: Date | null;

  @Column({ type: 'int', nullable: true })
  statusCode: number | null;

  @Column({ type: 'text', nullable: true })
  lastError: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
