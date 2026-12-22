import { ApiHideProperty, ApiProperty } from '@nestjs/swagger';
import { Exclude } from 'class-transformer';
import { Check, Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';
import { CHANNEL_TYPES } from '../alerts/alert-message.js';
import type { ChannelType } from '../alerts/alert-message.js';

/** Kinds of alert a channel can subscribe to. */
export const ALERT_EVENT_GROUPS = ['incident', 'degraded', 'slo'] as const;
export type AlertEventGroup = (typeof ALERT_EVENT_GROUPS)[number];

const quoted = (values: readonly string[]) => values.map((v) => `'${v}'`).join(', ');

/**
 * Somewhere alerts go: Slack, Discord, Microsoft Teams, a plain webhook or
 * email. One channel serves many monitors, so a team sets up its Slack once and
 * ticks it on each monitor.
 */
@Entity('notification_channels')
@Check('chk_channels_type', `"type" IN (${quoted(CHANNEL_TYPES)})`)
@Check('chk_channels_events', `"events" <@ ARRAY[${quoted(ALERT_EVENT_GROUPS)}]::text[]`)
export class NotificationChannel {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 100 })
  name: string;

  @ApiProperty({ enum: CHANNEL_TYPES })
  @Column({ type: 'varchar', length: 10 })
  type: ChannelType;

  /**
   * The webhook URL, or an email address. Chat webhook URLs embed a token, so it
   * is write-only: responses carry a hint such as the host instead.
   */
  @Column({ type: 'text' })
  @ApiHideProperty()
  @Exclude({ toPlainOnly: true })
  target: string;

  /** Plain webhooks are signed with this (HMAC-SHA256); shown once, when the channel is created. */
  @Column({ type: 'varchar', length: 80, nullable: true })
  @ApiHideProperty()
  @Exclude({ toPlainOnly: true })
  signingSecret: string | null;

  @ApiProperty({ enum: ALERT_EVENT_GROUPS, isArray: true })
  @Column({ type: 'text', array: true, default: () => `'{${ALERT_EVENT_GROUPS.join(',')}}'` })
  events: AlertEventGroup[];

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
