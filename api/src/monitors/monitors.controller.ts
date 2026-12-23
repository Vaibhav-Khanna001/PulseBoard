import {
  Body,
  ClassSerializerInterceptor,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Audit } from '../audit/audit.interceptor.js';
import { MinRole } from '../auth/auth.guard.js';
import { CreateMonitorDto } from './dto/create-monitor.dto.js';
import { MonitorListItemDto } from './dto/monitor-list-item.dto.js';
import { UpdateMonitorDto } from './dto/update-monitor.dto.js';
import { Monitor } from './monitor.entity.js';
import { MonitorsService } from './monitors.service.js';

@ApiTags('monitors')
@Controller('monitors')
// Applies the entity's @Exclude/@Expose rules: hides webhookUrl, adds alertChannel.
@UseInterceptors(ClassSerializerInterceptor)
export class MonitorsController {
  constructor(private readonly monitors: MonitorsService) {}

  /** All monitors, with their 24h uptime and latest results. */
  @Get()
  @ApiOkResponse({ type: [MonitorListItemDto] })
  findAll(): Promise<MonitorListItemDto[]> {
    return this.monitors.findAll();
  }

  @Post()
  @Audit('monitor.created')
  @ApiCreatedResponse({ type: Monitor })
  create(@Body() dto: CreateMonitorDto): Promise<Monitor> {
    return this.monitors.create(dto);
  }

  @Get(':id')
  @ApiOkResponse({ type: Monitor })
  @ApiNotFoundResponse({ description: 'Monitor not found' })
  findOne(@Param('id', ParseUUIDPipe) id: string): Promise<Monitor> {
    return this.monitors.findOne(id);
  }

  /** HEARTBEAT monitors: the ping URL the monitored job must call. Editors only (it is a secret). */
  @Get(':id/heartbeat')
  @MinRole('EDITOR')
  @ApiOkResponse({ description: '{ token, path }' })
  @ApiUnauthorizedResponse({ description: 'Login required' })
  @ApiNotFoundResponse({ description: 'Not a heartbeat monitor' })
  async heartbeat(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<{ token: string; path: string }> {
    const token = await this.monitors.heartbeatToken(id);
    return { token, path: `/api/heartbeat/${token}` };
  }

  /** Partial update. `isActive: false` pauses the monitor; `true` resumes it. */
  @Patch(':id')
  @Audit((req) => {
    const { isActive } = req.body as { isActive?: boolean };
    return isActive === false ? 'monitor.paused' : isActive ? 'monitor.resumed' : 'monitor.updated';
  })
  @ApiOkResponse({ type: Monitor })
  @ApiNotFoundResponse({ description: 'Monitor not found' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateMonitorDto,
  ): Promise<Monitor> {
    return this.monitors.update(id, dto);
  }

  /** Deletes the monitor with its check history and incidents. */
  @Delete(':id')
  @Audit('monitor.deleted', { entity: Monitor })
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({ description: 'Deleted' })
  @ApiNotFoundResponse({ description: 'Monitor not found' })
  remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.monitors.remove(id);
  }
}
