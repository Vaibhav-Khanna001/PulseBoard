import { Controller, Get } from '@nestjs/common';
import { StatsService } from './stats.service.js';
import type { StatusPage } from './stats.types.js';

/** Data for the public status page. Safe to expose: it never includes monitor URLs. */
@Controller('status')
export class StatusController {
  constructor(private readonly stats: StatsService) {}

  @Get()
  statusPage(): Promise<StatusPage> {
    return this.stats.statusPage();
  }
}
