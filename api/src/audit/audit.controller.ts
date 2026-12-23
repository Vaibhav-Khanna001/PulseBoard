import { Controller, Get, Query } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsNumberString, IsOptional, Max, Min } from 'class-validator';
import { MinRole } from '../auth/auth.guard.js';
import { AuditEvent } from './audit-event.entity.js';
import { AuditService } from './audit.service.js';

export class AuditQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  /** The id of the last event of the previous page. */
  @IsOptional()
  @IsNumberString({ no_symbols: true })
  before?: string;
}

@ApiTags('team')
@Controller('audit')
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  /** Who changed what, newest first. */
  @Get()
  @MinRole('VIEWER')
  @ApiOkResponse({ type: [AuditEvent] })
  list(@Query() query: AuditQueryDto): Promise<AuditEvent[]> {
    return this.audit.list(query.limit ?? 50, query.before);
  }
}
