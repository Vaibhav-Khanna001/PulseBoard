import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { INCIDENT_UPDATE_MAX_LENGTH, INCIDENT_UPDATE_STATUSES } from '../incident-update.entity.js';
import type { IncidentUpdateStatus } from '../incident-update.entity.js';

export class CreateIncidentUpdateDto {
  @IsIn(INCIDENT_UPDATE_STATUSES)
  @ApiProperty({ enum: INCIDENT_UPDATE_STATUSES })
  status: IncidentUpdateStatus;

  /** Shown on the public status page for public monitors: write it for customers. */
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(INCIDENT_UPDATE_MAX_LENGTH)
  message: string;
}
