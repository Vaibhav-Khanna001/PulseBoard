import { ApiProperty } from '@nestjs/swagger';
import { CHANNEL_TYPES } from '../alert-message.js';
import type { ChannelType } from '../alert-message.js';

/** Outcome of sending an alert to a notification channel. */
export class AlertDeliveryDto {
  delivered: boolean;

  @ApiProperty({ enum: CHANNEL_TYPES })
  channel: ChannelType;

  /** HTTP status of the last attempt; null if the webhook never answered. */
  @ApiProperty({ type: 'integer', nullable: true })
  statusCode: number | null;

  /** Why delivery failed, e.g. "HTTP 404", "ECONNREFUSED" or "Timeout after 5000 ms". */
  error: string | null;

  /** Attempts made, including retries of transient failures (at most 3). */
  @ApiProperty({ type: 'integer' })
  attempts: number;
}
