import {
  BadRequestException,
  Controller,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Monitor } from '../monitors/monitor.entity.js';
import { AlertsService } from './alerts.service.js';
import { AlertDeliveryDto } from './dto/alert-delivery.dto.js';

@ApiTags('alerts')
@Controller('monitors/:id/alerts')
export class AlertsController {
  constructor(
    @InjectRepository(Monitor) private readonly monitors: Repository<Monitor>,
    private readonly alerts: AlertsService,
  ) {}

  /**
   * Sends a test alert to the monitor's webhook and waits for the result, so a
   * user can confirm their Slack or Discord setup without waiting for an outage.
   */
  @Post('test')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: AlertDeliveryDto })
  @ApiBadRequestResponse({ description: 'The monitor has no alert webhook' })
  @ApiNotFoundResponse({ description: 'Monitor not found' })
  async sendTest(@Param('id', ParseUUIDPipe) id: string): Promise<AlertDeliveryDto> {
    const monitor = await this.monitors.findOneBy({ id });
    if (!monitor) throw new NotFoundException('Monitor not found');
    if (!monitor.webhookUrl) throw new BadRequestException('Monitor has no alert webhook');

    const now = new Date();
    return this.alerts.deliver(monitor.webhookUrl, {
      type: 'test',
      monitor: { id: monitor.id, name: monitor.name, url: monitor.url },
      cause: null,
      startedAt: now,
      resolvedAt: null,
      link: this.alerts.linkFor(monitor.id),
    });
  }
}
