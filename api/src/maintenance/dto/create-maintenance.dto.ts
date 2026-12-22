import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsISO8601,
  IsNotEmpty,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { MAINTENANCE_TITLE_MAX } from '../maintenance-window.entity.js';

export class CreateMaintenanceDto {
  /** Shown on the public status page, e.g. "Database upgrade". */
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAINTENANCE_TITLE_MAX)
  title: string;

  @IsISO8601({ strict: true })
  startsAt: string;

  /** After startsAt, in the future, and at most 30 days after startsAt. */
  @IsISO8601({ strict: true })
  endsAt: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  monitorIds: string[];
}
