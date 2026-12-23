// Integration test against the real PostgreSQL (docker compose up -d db).
// Proves that concurrent claimDue calls, as several API replicas would make,
// never hand the same monitor to two callers.
import { ConfigModule, ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import type { TestingModule } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DataSource, Like } from 'typeorm';
import { createDataSource, typeOrmOptions } from '../src/database.config.js';
import { Monitor } from '../src/monitors/monitor.entity.js';
import { MonitorsModule } from '../src/monitors/monitors.module.js';
import { MonitorsService } from '../src/monitors/monitors.service.js';

const PREFIX = 'claim-due-test-';

describe('MonitorsService.claimDue (PostgreSQL)', () => {
  let moduleRef: TestingModule;
  let monitors: MonitorsService;
  let dataSource: DataSource;

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, envFilePath: ['.env', '../.env'] }),
        TypeOrmModule.forRootAsync({
          inject: [ConfigService],
          useFactory: typeOrmOptions,
          dataSourceFactory: createDataSource,
        }),
        MonitorsModule,
      ],
    }).compile();
    monitors = moduleRef.get(MonitorsService);
    dataSource = moduleRef.get(DataSource);
  });

  beforeEach(async () => {
    await dataSource.getRepository(Monitor).delete({ name: Like(`${PREFIX}%`) });
  });

  afterAll(async () => {
    await dataSource.getRepository(Monitor).delete({ name: Like(`${PREFIX}%`) });
    await moduleRef.close();
  });

  async function insertMonitors(count: number, overrides: Partial<Monitor> = {}) {
    const repo = dataSource.getRepository(Monitor);
    const rows = Array.from({ length: count }, (_, i) =>
      repo.create({
        name: `${PREFIX}${i}`,
        url: 'https://example.com',
        nextCheckAt: new Date(Date.now() - 1_000),
        ...overrides,
      }),
    );
    return repo.save(rows);
  }

  it('hands every due monitor to exactly one of several concurrent callers', async () => {
    // Enough rows and callers that the claims really overlap in time.
    // Without SKIP LOCKED this reliably double-claims monitors.
    for (let round = 0; round < 3; round++) {
      await dataSource.getRepository(Monitor).delete({ name: Like(`${PREFIX}%`) });
      const created = await insertMonitors(200);
      const ids = new Set(created.map((m) => m.id));

      // Eight "replicas" claim at the same moment.
      const claims = await Promise.all(
        Array.from({ length: 8 }, () => monitors.claimDue(200)),
      );
      const claimed = claims.flat().filter((id) => ids.has(id));

      expect(new Set(claimed).size).toBe(claimed.length); // no monitor claimed twice
      expect(claimed.length).toBe(created.length); // none left behind
    }
  });

  it('pushes next_check_at forward by the interval, so a second claim gets nothing', async () => {
    const [m] = await insertMonitors(1, { intervalSeconds: 60 });

    expect(await monitors.claimDue(50)).toContain(m.id);
    expect(await monitors.claimDue(50)).not.toContain(m.id);

    const after = await dataSource.getRepository(Monitor).findOneByOrFail({ id: m.id });
    const secondsAhead = (after.nextCheckAt.getTime() - Date.now()) / 1000;
    expect(secondsAhead).toBeGreaterThan(55);
    expect(secondsAhead).toBeLessThanOrEqual(60);
  });

  it('schedules the next check from when this one was due, so intervals do not stretch', async () => {
    const due = new Date(Date.now() - 3_000);
    const [m] = await insertMonitors(1, { intervalSeconds: 60, nextCheckAt: due });

    expect(await monitors.claimDue(50)).toContain(m.id);

    const after = await dataSource.getRepository(Monitor).findOneByOrFail({ id: m.id });
    expect(after.nextCheckAt.getTime() - due.getTime()).toBe(60_000);
  });

  it('skips ahead instead of catching up when a monitor is more than an interval behind', async () => {
    const [m] = await insertMonitors(1, {
      intervalSeconds: 60,
      nextCheckAt: new Date(Date.now() - 10 * 60_000),
    });

    expect(await monitors.claimDue(50)).toContain(m.id);
    expect(await monitors.claimDue(50)).not.toContain(m.id); // no burst of missed checks

    const after = await dataSource.getRepository(Monitor).findOneByOrFail({ id: m.id });
    const secondsAhead = (after.nextCheckAt.getTime() - Date.now()) / 1000;
    expect(secondsAhead).toBeGreaterThan(55);
    expect(secondsAhead).toBeLessThanOrEqual(60);
  });

  it('never claims paused monitors or monitors that are not due yet', async () => {
    const [paused] = await insertMonitors(1, { isActive: false });
    const [future] = await insertMonitors(1, { nextCheckAt: new Date(Date.now() + 60_000) });

    const claimed = await monitors.claimDue(50);
    expect(claimed).not.toContain(paused.id);
    expect(claimed).not.toContain(future.id);
  });
});
