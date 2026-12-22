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

  /** A fast, steady service. */
  @Get('auth')
  async auth(): Promise<{ status: 'ok' }> {
    await sleep(20 + Math.floor(Math.random() * 60));
    return { status: 'ok' };
  }

  /**
   * Usually quick, with an occasional latency spike (1 request in 10 takes 1.2–2.5 s).
   * For 5 minutes in every 20 it is slow throughout, like a nightly re-index, so its
   * degraded threshold (1 s) turns it DEGRADED and back on a predictable schedule.
   */
  @Get('search')
  async search(): Promise<{ status: 'ok' }> {
    const reindexing = new Date().getUTCMinutes() % 20 >= 15;
    const spike = reindexing || Math.random() < 0.1;
    await sleep(
      spike ? 1200 + Math.floor(Math.random() * 1300) : 80 + Math.floor(Math.random() * 120),
    );
    return { status: 'ok' };
  }

  /** JSON health document; reports "degraded" about 10% of the time (a JSON check catches it). */
  @Get('inventory')
  async inventory(): Promise<{ status: 'ok' | 'degraded'; queueDepth: number }> {
    await sleep(40 + Math.floor(Math.random() * 100));
    const degraded = Math.random() < 0.1;
    return {
      status: degraded ? 'degraded' : 'ok',
      queueDepth: degraded ? 950 : Math.floor(Math.random() * 40),
    };
  }

  /** Always down. */
  @Get('down')
  down(): never {
    throw new ServiceUnavailableException('Simulated outage');
  }
}
