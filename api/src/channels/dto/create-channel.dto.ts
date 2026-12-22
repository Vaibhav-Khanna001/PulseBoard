import { Transform } from 'class-transformer';
import {
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { CHANNEL_TYPES } from '../../alerts/alert-message.js';
import type { ChannelType } from '../../alerts/alert-message.js';
import { ALERT_EVENT_GROUPS } from '../notification-channel.entity.js';
import type { AlertEventGroup } from '../notification-channel.entity.js';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreateChannelDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name: string;

  @IsIn(CHANNEL_TYPES)
  type: ChannelType;

  /** The webhook URL, or for email the address. Write-only: responses show `targetHint`. */
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(2048)
  target: string;

  /** Which alerts to receive; all of them when left out. */
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique()
  @IsIn(ALERT_EVENT_GROUPS, { each: true })
  events?: AlertEventGroup[];
}
