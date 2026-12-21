import { PartialType } from '@nestjs/mapped-types';
import { IsBoolean, IsOptional } from 'class-validator';
import { CreateMonitorDto } from './create-monitor.dto.js';

export class UpdateMonitorDto extends PartialType(CreateMonitorDto) {
  /** false pauses the monitor; true resumes it. */
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
