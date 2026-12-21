import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import { STATS_RANGES } from '../stats.types.js';
import type { StatsRange } from '../stats.types.js';

export class StatsQueryDto {
  /** Time window: last hour, day or week. */
  @ApiPropertyOptional({ enum: STATS_RANGES, default: '24h' })
  @IsOptional()
  @IsIn([...STATS_RANGES])
  range: StatsRange = '24h';
}
