import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import type { CheckResult } from '../checks/check-result.entity.js';
import { LimitQueryDto } from './dto/limit-query.dto.js';
import { StatsQueryDto } from './dto/stats-query.dto.js';
import { StatsService } from './stats.service.js';
import type { IncidentView, MonitorStats } from './stats.types.js';

@Controller('monitors/:id')
export class StatsController {
  constructor(private readonly stats: StatsService) {}

  /** Uptime %, average and p95 latency, and a latency/uptime time series. */
  @Get('stats')
  async monitorStats(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: StatsQueryDto,
  ): Promise<MonitorStats> {
    await this.stats.assertMonitorExists(id);
    return this.stats.monitorStats(id, query.range);
  }

  /** Latest check results, newest first. */
  @Get('checks')
  async recentChecks(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: LimitQueryDto,
  ): Promise<CheckResult[]> {
    await this.stats.assertMonitorExists(id);
    return this.stats.recentChecks(id, query.limit);
  }

  /** Incident history, newest first. */
  @Get('incidents')
  async incidents(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: LimitQueryDto,
  ): Promise<IncidentView[]> {
    await this.stats.assertMonitorExists(id);
    return this.stats.incidents(id, query.limit);
  }
}
