import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { MONITOR_LIMITS as L, MONITOR_METHODS } from '../monitor.types.js';
import type { MonitorMethod } from '../monitor.types.js';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CreateMonitorDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(L.nameMaxLength)
  name: string;

  // require_tld: false lets http://localhost URLs through (the demo monitors use them).
  @Transform(trim)
  @IsUrl({
    require_tld: false,
    require_protocol: true,
    protocols: ['http', 'https'],
  })
  @MaxLength(2048)
  url: string;

  @ApiPropertyOptional({ enum: MONITOR_METHODS, default: 'GET' })
  @IsOptional()
  @IsIn([...MONITOR_METHODS])
  method?: MonitorMethod;

  @IsOptional()
  @IsInt()
  @Min(L.intervalSeconds.min)
  @Max(L.intervalSeconds.max)
  @ApiPropertyOptional({ type: 'integer' })
  intervalSeconds?: number;

  @IsOptional()
  @IsInt()
  @Min(L.timeoutMs.min)
  @Max(L.timeoutMs.max)
  @ApiPropertyOptional({ type: 'integer' })
  timeoutMs?: number;

  /** Exact status code that counts as up. Omit or send null to accept any status below 400. */
  @IsOptional()
  @IsInt()
  @Min(L.expectedStatus.min)
  @Max(L.expectedStatus.max)
  @ApiPropertyOptional({ type: 'integer', nullable: true })
  expectedStatus?: number | null;

  @IsOptional()
  @IsInt()
  @Min(L.failureThreshold.min)
  @Max(L.failureThreshold.max)
  @ApiPropertyOptional({ type: 'integer' })
  failureThreshold?: number;

  @IsOptional()
  @IsBoolean()
  isPublic?: boolean;
}
