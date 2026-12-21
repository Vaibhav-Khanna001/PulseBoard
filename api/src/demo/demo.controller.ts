import {
  Controller,
  Get,
  InternalServerErrorException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { setTimeout as sleep } from 'node:timers/promises';

/** Simulated services for demo mode, so incidents happen without breaking anything real. */
@ApiTags('demo')
@Controller('demo')
export class DemoController {
  /** Healthy about 70% of the time, with realistic, uneven latency (50–600 ms). */
  @Get('flaky')
  async flaky(): Promise<{ status: 'ok' }> {
    await sleep(50 + Math.floor(Math.random() * 550));
    if (Math.random() < 0.3) {
      throw new InternalServerErrorException('Simulated failure');
    }
    return { status: 'ok' };
  }

  /** Always down. */
  @Get('down')
  down(): never {
    throw new ServiceUnavailableException('Simulated outage');
  }
}
