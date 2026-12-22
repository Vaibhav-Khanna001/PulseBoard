import { ApiProperty } from '@nestjs/swagger';
import { CHANNEL_TYPES } from '../../alerts/alert-message.js';
import type { ChannelType } from '../../alerts/alert-message.js';
import { ALERT_EVENT_GROUPS } from '../notification-channel.entity.js';
import type { AlertEventGroup } from '../notification-channel.entity.js';

/** A channel as listed for admins: never its URL, only a hint at where it points. */
export class ChannelDto {
  id: string;
  name: string;
  @ApiProperty({ enum: CHANNEL_TYPES })
  type: ChannelType;
  /** The webhook's host, e.g. "hooks.slack.com". */
  targetHint: string;
  @ApiProperty({ enum: ALERT_EVENT_GROUPS, isArray: true })
  events: AlertEventGroup[];
  /** How many monitors send alerts here. */
  monitorCount: number;
  createdAt: Date;
}

export class CreatedChannelDto extends ChannelDto {
  /** Plain webhooks only: the HMAC signing secret. Returned this once; store it now. */
  @ApiProperty({ type: 'string', nullable: true })
  signingSecret: string | null;
}
