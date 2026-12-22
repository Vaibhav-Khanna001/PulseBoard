import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import { STATS_RANGES } from '../stats.types.js';
import type { StatsRange } from '../stats.types.js';

export class BadgeQueryDto {
  /** Time window for the uptime badge. */
  @ApiPropertyOptional({ enum: STATS_RANGES, default: '30d' })
  @IsOptional()
  @IsIn([...STATS_RANGES])
  range: StatsRange = '30d';
}
