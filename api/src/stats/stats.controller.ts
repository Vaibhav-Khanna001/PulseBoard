import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiNotFoundResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { CheckResult } from '../checks/check-result.entity.js';
import { LimitQueryDto } from './dto/limit-query.dto.js';
import { StatsQueryDto } from './dto/stats-query.dto.js';
import { IncidentDto, MonitorStatsDto } from './dto/stats-response.dto.js';
import { StatsService } from './stats.service.js';

@ApiTags('stats')
@ApiNotFoundResponse({ description: 'Monitor not found' })
@Controller('monitors/:id')
export class StatsController {
  constructor(private readonly stats: StatsService) {}

  /** Uptime %, average and p95 latency, and a latency/uptime time series. */
  @Get('stats')
  @ApiOkResponse({ type: MonitorStatsDto })
  async monitorStats(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: StatsQueryDto,
  ): Promise<MonitorStatsDto> {
    await this.stats.assertMonitorExists(id);
    return this.stats.monitorStats(id, query.range);
  }

  /** Latest check results, newest first. */
  @Get('checks')
  @ApiOkResponse({ type: [CheckResult] })
  async recentChecks(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: LimitQueryDto,
  ): Promise<CheckResult[]> {
    await this.stats.assertMonitorExists(id);
    return this.stats.recentChecks(id, query.limit);
  }

  /** Incident history, newest first. */
  @Get('incidents')
  @ApiOkResponse({ type: [IncidentDto] })
  async incidents(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: LimitQueryDto,
  ): Promise<IncidentDto[]> {
    await this.stats.assertMonitorExists(id);
    return this.stats.incidents(id, query.limit);
  }
}
