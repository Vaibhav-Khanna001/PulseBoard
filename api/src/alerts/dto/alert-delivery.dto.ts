import { ApiProperty } from '@nestjs/swagger';
import { ALERT_CHANNELS } from '../alert-message.js';
import type { AlertChannel } from '../alert-message.js';

/** Outcome of sending an alert to a monitor's webhook. */
export class AlertDeliveryDto {
  delivered: boolean;

  @ApiProperty({ enum: ALERT_CHANNELS })
  channel: AlertChannel;

  /** HTTP status of the last attempt; null if the webhook never answered. */
  @ApiProperty({ type: 'integer', nullable: true })
  statusCode: number | null;

  /** Why delivery failed, e.g. "HTTP 404", "ECONNREFUSED" or "Timeout after 5000 ms". */
  error: string | null;

  /** Attempts made, including retries of transient failures (at most 3). */
  @ApiProperty({ type: 'integer' })
  attempts: number;
}
