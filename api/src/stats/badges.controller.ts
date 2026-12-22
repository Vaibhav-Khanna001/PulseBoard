import {
  Controller,
  Get,
  Header,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Query,
} from '@nestjs/common';
import { ApiNotFoundResponse, ApiOkResponse, ApiProduces, ApiTags } from '@nestjs/swagger';
import { DataSource } from 'typeorm';
import type { MonitorStatus } from '../monitors/monitor.types.js';
import { BADGE_COLORS, renderBadge, uptimeColor } from './badge.js';
import { BadgeQueryDto } from './dto/badge-query.dto.js';
import { StatsService } from './stats.service.js';

const STATUS_BADGE: Record<MonitorStatus, { text: string; color: string }> = {
  UP: { text: 'up', color: BADGE_COLORS.good },
  DEGRADED: { text: 'degraded', color: BADGE_COLORS.warning },
  DOWN: { text: 'down', color: BADGE_COLORS.critical },
  PENDING: { text: 'pending', color: BADGE_COLORS.neutral },
  PAUSED: { text: 'paused', color: BADGE_COLORS.neutral },
  MAINTENANCE: { text: 'maintenance', color: BADGE_COLORS.info },
};

/**
 * SVG badges for READMEs and wikis. Public like the status page, and for the
 * same monitors only: public and not paused. Cached for a minute, and allowed
 * to be embedded from other sites (helmet's default resource policy is same-origin).
 */
@ApiTags('status')
@ApiProduces('image/svg+xml')
@ApiNotFoundResponse({ description: 'No public, active monitor with this id' })
@Controller('badges/:id')
export class BadgesController {
  constructor(
    private readonly dataSource: DataSource,
    private readonly stats: StatsService,
  ) {}

  /** Current status, e.g. "Payments API | up". */
  @Get('status.svg')
  @ApiOkResponse({ description: 'SVG badge' })
  @Header('Content-Type', 'image/svg+xml; charset=utf-8')
  @Header('Cache-Control', 'public, max-age=60')
  @Header('Cross-Origin-Resource-Policy', 'cross-origin')
  async status(@Param('id', ParseUUIDPipe) id: string): Promise<string> {
    const monitor = await this.publicMonitor(id);
    const badge = STATUS_BADGE[monitor.status];
    return renderBadge(monitor.name, badge.text, badge.color);
  }

  /** Uptime over a range, e.g. "uptime 30d | 99.95%". */
  @Get('uptime.svg')
  @ApiOkResponse({ description: 'SVG badge' })
  @Header('Content-Type', 'image/svg+xml; charset=utf-8')
  @Header('Cache-Control', 'public, max-age=60')
  @Header('Cross-Origin-Resource-Policy', 'cross-origin')
  async uptime(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: BadgeQueryDto,
  ): Promise<string> {
    await this.publicMonitor(id);
    const { uptimePct } = await this.stats.monitorStats(id, query.range);
    const text = uptimePct === null ? 'no data' : `${uptimePct}%`;
    return renderBadge(`uptime ${query.range}`, text, uptimeColor(uptimePct));
  }

  private async publicMonitor(id: string): Promise<{ name: string; status: MonitorStatus }> {
    const [monitor] = (await this.dataSource.query(
      'SELECT name, status FROM monitors WHERE id = $1 AND is_public AND is_active',
      [id],
    )) as { name: string; status: MonitorStatus }[];
    if (!monitor) throw new NotFoundException('Monitor not found');
    return monitor;
  }
}
