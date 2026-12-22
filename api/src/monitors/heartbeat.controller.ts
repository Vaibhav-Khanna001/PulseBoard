import { Controller, Get, HttpCode, NotFoundException, Param, Post } from '@nestjs/common';
import { ApiNotFoundResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { PublicWrite } from '../auth/admin.guard.js';
import { MonitorsService } from './monitors.service.js';

/** Tokens are 32 base64url characters; anything else is rejected without a query. */
const TOKEN = /^[A-Za-z0-9_-]{20,64}$/;

/**
 * The ping URL a monitored job calls when it runs, e.g. the last line of a cron job:
 * `curl -fsS https://<host>/api/heartbeat/<token>`. GET and POST both work.
 */
@ApiTags('heartbeat')
@Controller('heartbeat')
export class HeartbeatController {
  constructor(private readonly monitors: MonitorsService) {}

  @Get(':token')
  @ApiOkResponse({ description: 'Ping recorded' })
  @ApiNotFoundResponse({ description: 'Unknown token' })
  ping(@Param('token') token: string): Promise<{ ok: true }> {
    return this.record(token);
  }

  @Post(':token')
  @PublicWrite() // the job authenticates with the secret token in the URL
  @HttpCode(200)
  @ApiOkResponse({ description: 'Ping recorded' })
  @ApiNotFoundResponse({ description: 'Unknown token' })
  pingPost(@Param('token') token: string): Promise<{ ok: true }> {
    return this.record(token);
  }

  private async record(token: string): Promise<{ ok: true }> {
    if (!TOKEN.test(token) || !(await this.monitors.recordHeartbeat(token))) {
      throw new NotFoundException('Unknown heartbeat token');
    }
    return { ok: true };
  }
}
