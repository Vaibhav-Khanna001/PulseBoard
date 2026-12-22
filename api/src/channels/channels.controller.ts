import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { AlertsService } from '../alerts/alerts.service.js';
import { AlertDeliveryDto } from '../alerts/dto/alert-delivery.dto.js';
import { AdminOnly } from '../auth/admin.guard.js';
import { ChannelsService } from './channels.service.js';
import { ChannelDto, CreatedChannelDto } from './dto/channel.dto.js';
import { CreateChannelDto } from './dto/create-channel.dto.js';

@ApiTags('channels')
@Controller('channels')
export class ChannelsController {
  constructor(
    private readonly channels: ChannelsService,
    private readonly alerts: AlertsService,
  ) {}

  /** Admin only: where alerts go is internal, even with the URLs hidden. */
  @Get()
  @AdminOnly()
  @ApiOkResponse({ type: [ChannelDto] })
  list(): Promise<ChannelDto[]> {
    return this.channels.list();
  }

  @Post()
  @ApiCreatedResponse({ type: CreatedChannelDto })
  @ApiBadRequestResponse({ description: 'Invalid name, type, target or events' })
  create(@Body() dto: CreateChannelDto): Promise<CreatedChannelDto> {
    return this.channels.create(dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({ description: 'Deleted; its monitors no longer alert here' })
  @ApiNotFoundResponse({ description: 'Channel not found' })
  remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.channels.remove(id);
  }

  /**
   * Sends a test alert and waits for the result, so a team can confirm its
   * Slack or Discord setup without waiting for an outage.
   */
  @Post(':id/test')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: AlertDeliveryDto })
  @ApiNotFoundResponse({ description: 'Channel not found' })
  async test(@Param('id', ParseUUIDPipe) id: string): Promise<AlertDeliveryDto> {
    const channel = await this.channels.findOne(id);
    const now = new Date();
    return this.alerts.deliver(channel, {
      type: 'test',
      monitor: { id: channel.id, name: channel.name, url: targetHintUrl(channel.target) },
      cause: null,
      startedAt: now,
      resolvedAt: null,
      link: null,
    });
  }
}

/** The test message names the channel; show only the webhook's origin, never its token. */
function targetHintUrl(target: string): string {
  return new URL(target).origin;
}
