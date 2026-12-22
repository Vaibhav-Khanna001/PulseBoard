// Integration tests against the real PostgreSQL: hourly roll-ups, and retention
// that never deletes a raw check before its hour is rolled up.
import { ConfigModule, ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import type { TestingModule } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DataSource, Like } from 'typeorm';
import { ChecksModule } from '../src/checks/checks.module.js';
import { RetentionService } from '../src/checks/retention.service.js';
import { createDataSource, typeOrmOptions } from '../src/database.config.js';
import { Monitor } from '../src/monitors/monitor.entity.js';
import { RollupService } from '../src/stats/rollup.service.js';
import { HISTOGRAM_SIZE } from '../src/stats/rollups.js';
import { StatsModule } from '../src/stats/stats.module.js';

const PREFIX = 'retention-test-';

describe('Roll-ups and retention (PostgreSQL)', () => {
  let moduleRef: TestingModule;
  let dataSource: DataSource;
  let rollups: RollupService;
  let retention: RetentionService;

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
        StatsModule,
      ],
    }).compile();
    dataSource = moduleRef.get(DataSource);
    rollups = moduleRef.get(RollupService);
    retention = moduleRef.get(RetentionService);
  });

  // Roll-ups resume from the newest rolled-up hour, so backdated test rows need an empty table.
  beforeEach(() => dataSource.query('DELETE FROM check_rollups_hourly'));

  afterAll(async () => {
    await dataSource.getRepository(Monitor).delete({ name: Like(`${PREFIX}%`) });
    await moduleRef.close();
  });

  const newMonitor = () =>
    dataSource
      .getRepository(Monitor)
      .save({ name: `${PREFIX}${Date.now()}-${Math.random()}`, url: 'https://example.com' });

  /** Inserts one check result at an exact time. */
  const insert = (monitorId: string, at: string, isUp: boolean, ms: number | null) =>
    dataSource.query(
      `INSERT INTO check_results (monitor_id, checked_at, is_up, response_time_ms)
       VALUES ($1, $2::timestamptz, $3, $4)`,
      [monitorId, at, isUp, ms],
    );

  const rows = (monitorId: string) =>
    dataSource.query(
      `SELECT hour, checks, up_checks AS "upChecks", latency_sum_ms::int AS "sum",
              latency_count AS "count", latency_histogram AS "histogram"
         FROM check_rollups_hourly WHERE monitor_id = $1 ORDER BY hour`,
      [monitorId],
    ) as Promise<
      {
        hour: Date;
        checks: number;
        upChecks: number;
        sum: number;
        count: number;
        histogram: number[];
      }[]
    >;

  it('sums each UTC hour exactly, with a latency histogram of successful checks', async () => {
    const m = await newMonitor();
    const h = '2026-01-10T08';
    await insert(m.id, `${h}:05:00Z`, true, 20); // bucket 0 (< 25 ms)
    await insert(m.id, `${h}:20:00Z`, true, 120); // bucket 4 ([100, 150))
    await insert(m.id, `${h}:59:59Z`, true, 12000); // overflow bucket (>= 10 s)
    await insert(m.id, `${h}:30:00Z`, false, null); // down: counted, no latency
    await insert(m.id, '2026-01-10T09:00:00Z', false, 900); // next hour; a down check's latency is ignored

    expect(await rollups.rollUp()).toBe(2);
    const [first, second] = await rows(m.id);
    expect(first).toMatchObject({ checks: 4, upChecks: 3, sum: 12140, count: 3 });
    expect(new Date(first.hour).toISOString()).toBe('2026-01-10T08:00:00.000Z');
    expect(first.histogram).toEqual(
      Array.from({ length: HISTOGRAM_SIZE }, (_, i) => (i === 0 || i === 4 || i === 23 ? 1 : 0)),
    );
    expect(second).toMatchObject({ checks: 1, upChecks: 0, sum: 0, count: 0 });
    expect(second.histogram.every((n) => n === 0)).toBe(true);
  });

  it('gives the same rows when run again, and recomputes the newest hour as checks arrive', async () => {
    const m = await newMonitor();
    await insert(m.id, '2026-02-01T10:10:00Z', true, 50);
    await rollups.rollUp();
    const before = await rows(m.id);
    await rollups.rollUp();
    expect(await rows(m.id)).toEqual(before);

    await insert(m.id, '2026-02-01T10:40:00Z', true, 70);
    await rollups.rollUp();
    expect(await rows(m.id)).toMatchObject([{ checks: 2, sum: 120 }]);
  });

  it('keeps raw checks until they are rolled up, then deletes those older than 7 days', async () => {
    const m = await newMonitor();
    for (const age of ['8 days', '6 days', '1 minute']) {
      await dataSource.query(
        `INSERT INTO check_results (monitor_id, checked_at, is_up) VALUES ($1, now() - $2::interval, true)`,
        [m.id, age],
      );
    }
    const kept = async () =>
      (
        (await dataSource.query(
          'SELECT count(*)::int AS n FROM check_results WHERE monitor_id = $1',
          [m.id],
        )) as [{ n: number }]
      )[0].n;

    await retention.purge();
    expect(await kept()).toBe(3); // nothing rolled up yet: nothing may go

    await rollups.rollUp();
    await retention.purge();
    expect(await kept()).toBe(2);
    expect((await rows(m.id)).reduce((n, r) => n + r.checks, 0)).toBe(3); // history survives in roll-ups
  });

  it('deletes roll-ups older than 100 days', async () => {
    const m = await newMonitor();
    await insert(m.id, new Date(Date.now() - 101 * 86_400_000).toISOString(), true, 10);
    await insert(m.id, new Date(Date.now() - 99 * 86_400_000).toISOString(), true, 10);
    await rollups.rollUp();
    expect(await retention.purge()).toMatchObject({ rollups: 1 });
    expect(await rows(m.id)).toHaveLength(1);
  });
});
