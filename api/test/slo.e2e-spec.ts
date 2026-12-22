// Integration test against PostgreSQL (pulseboard_test): known check histories
// must produce the exact error budget, burn rates and alert level.
import { ConfigModule, ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import type { TestingModule } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DataSource, Like } from 'typeorm';
import { CheckResult } from '../src/checks/check-result.entity.js';
import { createDataSource, typeOrmOptions } from '../src/database.config.js';
import { Monitor } from '../src/monitors/monitor.entity.js';
import { ChecksModule } from '../src/checks/checks.module.js';
import { IncidentsModule } from '../src/incidents/incidents.module.js';
import { SloModule } from '../src/slo/slo.module.js';
import { SloService } from '../src/slo/slo.service.js';
import { RollupService } from '../src/stats/rollup.service.js';
import { StatsModule } from '../src/stats/stats.module.js';

const PREFIX = 'slo-test-';
const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000);

describe('SloService (PostgreSQL)', () => {
  let moduleRef: TestingModule;
  let slo: SloService;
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
        ChecksModule,
        IncidentsModule,
        StatsModule,
        SloModule,
      ],
    }).compile();
    slo = moduleRef.get(SloService);
    dataSource = moduleRef.get(DataSource);
  });

  afterEach(async () => {
    await dataSource.getRepository(Monitor).delete({ name: Like(`${PREFIX}%`) });
  });

  afterAll(() => moduleRef.close());

  const createMonitor = (name: string, sloTarget: number | null = 99) =>
    dataSource
      .getRepository(Monitor)
      .save(
        dataSource
          .getRepository(Monitor)
          .create({ name: `${PREFIX}${name}`, url: 'https://example.com', sloTarget }),
      );

  /** Inserts checks at the given ages, then rolls them up so the 30-day budget sees them. */
  const insertChecks = async (
    monitorId: string,
    checks: { minutesAgo: number; isUp: boolean }[],
  ) => {
    await dataSource
      .createQueryBuilder()
      .insert()
      .into(CheckResult)
      .values(
        checks.map((c) => ({
          monitorId,
          checkedAt: minutesAgo(c.minutesAgo),
          isUp: c.isUp,
          statusCode: c.isUp ? 200 : 500,
          responseTimeMs: c.isUp ? 100 : null,
        })),
      )
      .execute();
    await dataSource.query('DELETE FROM check_rollups_hourly'); // roll-ups resume from the newest hour
    await moduleRef.get(RollupService).rollUp();
  };

  const range = (n: number, from: number, step: number, isUp: (i: number) => boolean) =>
    Array.from({ length: n }, (_, i) => ({ minutesAgo: from + i * step, isUp: isUp(i) }));

  it('spends the budget and pages when the last hour and 5 minutes burn fast', async () => {
    const m = await createMonitor('page');
    await insertChecks(m.id, [
      // 96 checks 8–24 h ago, 2 failed: only the 30-day budget sees them.
      ...range(96, 8 * 60, 10, (i) => i >= 2),
      // 4 checks in the last 4 minutes, 2 failed: every burn window sees them.
      ...range(4, 1, 1, (i) => i >= 2),
    ]);

    const result = await slo.budget(m.id);

    expect(result).toMatchObject({
      target: 99,
      windowDays: 30,
      totalChecks: 100,
      failedChecks: 4,
      uptimePct: 96,
      allowedFailures: 1, // 1 % of 100 checks
      budgetRemainingPct: -300, // 4 failures against 1 allowed
      alertLevel: 'PAGE',
    });
    // 2 of 4 failed = 50 % errors against a 1 % allowance.
    for (const w of result.windows) {
      expect(w).toMatchObject({ totalChecks: 4, failedChecks: 2, burnRate: 50 });
    }
  });

  it('raises a ticket, not a page, when the last 5 minutes are quiet', async () => {
    const m = await createMonitor('ticket');
    await insertChecks(m.id, [
      ...range(20, 2 * 60, 10, (i) => i >= 2), // 2–5 h ago, 2 failed
      ...range(3, 10, 5, (i) => i >= 1), // 10–20 min ago, 1 failed
    ]);

    const result = await slo.budget(m.id);

    const byWindow = Object.fromEntries(result.windows.map((w) => [w.window, w]));
    expect(byWindow['5m']).toMatchObject({ totalChecks: 0, burnRate: null });
    expect(byWindow['30m']).toMatchObject({ totalChecks: 3, failedChecks: 1, burnRate: 33.33 });
    expect(byWindow['6h']).toMatchObject({ totalChecks: 23, failedChecks: 3, burnRate: 13.04 });
    expect(result.alertLevel).toBe('TICKET');
  });

  it('reports a full budget and no alert for a monitor without checks', async () => {
    const m = await createMonitor('empty', 99.9);

    expect(await slo.budget(m.id)).toMatchObject({
      totalChecks: 0,
      uptimePct: null,
      allowedFailures: 0,
      budgetRemainingPct: 100,
      alertLevel: 'NONE',
    });
  });

  it('returns 404 for a monitor without an SLO, or no monitor at all', async () => {
    const m = await createMonitor('no-slo', null);

    await expect(slo.budget(m.id)).rejects.toThrow('This monitor has no SLO');
    await expect(slo.budget('00000000-0000-4000-8000-000000000000')).rejects.toThrow(
      'Monitor not found',
    );
  });
});
