import { Injectable, Logger } from '@nestjs/common';
import type { OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { Monitor } from '../monitors/monitor.entity.js';

/** Any constant works; it only has to be the same in every replica. */
const SEED_LOCK_KEY = 70_412_026;

/** Fills an empty database with demo monitors, so the dashboard is alive within seconds. */
@Injectable()
export class DemoSeedService implements OnApplicationBootstrap {
  private readonly logger = new Logger(DemoSeedService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly config: ConfigService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const self = `http://localhost:${this.config.get<string>('PORT') ?? '3000'}/api/demo`;

    const seeded = await this.dataSource.transaction(async (em) => {
      // Several replicas can start at once. The advisory lock lets only one of them
      // check for an empty table and seed it; the others wait, then see it is not empty.
      await em.query('SELECT pg_advisory_xact_lock($1)', [SEED_LOCK_KEY]);
      if ((await em.count(Monitor)) > 0) return 0;

      const monitors = em.create(Monitor, [
        { name: 'GitHub', url: 'https://github.com', intervalSeconds: 60 },
        { name: 'Wikipedia', url: 'https://www.wikipedia.org', intervalSeconds: 60 },
        {
          name: 'Payments API (demo)',
          url: `${self}/flaky`,
          intervalSeconds: 10,
          failureThreshold: 2,
        },
        {
          name: 'Legacy reports (demo)',
          url: `${self}/down`,
          intervalSeconds: 30,
          isPublic: false,
        },
      ]);
      await em.save(monitors);
      return monitors.length;
    });

    if (seeded > 0) this.logger.log(`Seeded ${seeded} demo monitors`);
  }
}
