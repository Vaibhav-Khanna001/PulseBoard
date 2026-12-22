import { Controller, Get, Query } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { HistoryQueryDto } from './dto/history-query.dto.js';
import { IncidentHistoryDto, StatusPageDto } from './dto/stats-response.dto.js';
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

  /** Past and ongoing incidents of the services on the status page, with the team's updates. */
  @Get('incidents')
  @ApiOkResponse({ type: IncidentHistoryDto })
  incidentHistory(@Query() query: HistoryQueryDto): Promise<IncidentHistoryDto> {
    return this.stats.incidentHistory(query.limit, query.before);
  }
}
