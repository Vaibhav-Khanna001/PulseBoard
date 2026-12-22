import { randomBytes } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import type { OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource, IsNull } from 'typeorm';
import { Monitor } from '../monitors/monitor.entity.js';
import { demoCatalog } from './demo-catalog.js';

/** Any constant works; it only has to be the same in every replica. */
const SEED_LOCK_KEY = 70_412_026;

/**
 * Keeps the demo catalog complete: at start-up, every catalog monitor that is
 * missing (matched by name) is created, so an existing database picks up new demo
 * services too. Monitors added by hand are never touched.
 */
/** Catalog settings that existing demo monitors get when they have none. */
const BACKFILLED_SETTINGS = ['groupName', 'degradedThresholdMs', 'sloTarget'] as const;

@Injectable()
export class DemoSeedService implements OnApplicationBootstrap {
  private readonly logger = new Logger(DemoSeedService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly config: ConfigService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const self = `http://localhost:${this.config.get<string>('PORT') ?? '3000'}/api/demo`;

    const added = await this.dataSource.transaction(async (em) => {
      // Several replicas can start at once; the advisory lock lets one of them seed.
      await em.query('SELECT pg_advisory_xact_lock($1)', [SEED_LOCK_KEY]);
      const existing = new Set(
        (await em.find(Monitor, { select: { name: true } })).map((m) => m.name),
      );
      const catalog = demoCatalog(self);

      const missing = catalog
        .filter((m) => !existing.has(m.name))
        .map((m) =>
          em.create(Monitor, {
            ...m,
            heartbeatToken: m.type === 'HEARTBEAT' ? randomBytes(24).toString('base64url') : null,
          }),
        );
      await em.save(missing);

      // Demo monitors seeded by an older version lack settings added since (groups,
      // degraded thresholds): fill those in, but never overwrite a value someone set.
      for (const m of catalog) {
        if (!existing.has(m.name)) continue;
        for (const field of BACKFILLED_SETTINGS) {
          const value = m[field];
          if (value === undefined || value === null) continue;
          await em.update(Monitor, { name: m.name, [field]: IsNull() }, { [field]: value });
        }
      }
      return missing.length;
    });

    if (added > 0) this.logger.log(`Added ${added} demo monitors`);
  }
}
