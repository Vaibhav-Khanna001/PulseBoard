import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { StatusPageDto } from './dto/stats-response.dto.js';
import { StatsService } from './stats.service.js';

/** Data for the public status page. Safe to expose: it never includes monitor URLs. */
@ApiTags('status')
@Controller('status')
export class StatusController {
  constructor(private readonly stats: StatsService) {}

  @Get()
  @ApiOkResponse({ type: StatusPageDto })
  statusPage(): Promise<StatusPageDto> {
    return this.stats.statusPage();
  }
}
