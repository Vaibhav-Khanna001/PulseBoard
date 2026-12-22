import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsISO8601, IsInt, IsOptional, Max, Min } from 'class-validator';

export class HistoryQueryDto {
  /** How many incidents to return (1–100). */
  @ApiPropertyOptional({ type: 'integer', minimum: 1, maximum: 100, default: 25 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 25;

  /** Only incidents that started before this time: pass the previous page's `nextBefore`. */
  @IsOptional()
  @IsISO8601({ strict: true })
  before?: string;
}
