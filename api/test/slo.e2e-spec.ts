// Integration test against PostgreSQL (pulseboard_test): known check histories
// must produce the exact error budget, burn rates and alert level.
import { ConfigModule, ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import type { TestingModule } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DataSource, Like } from 'typeorm';
import { CheckResult } from '../src/checks/check-result.entity.js';
import { createDataSource, typeOrmOptions } from '../src/database.config.js';
import type { ChannelType } from '../src/alerts/alert-message.js';
import { NotificationChannel } from '../src/channels/notification-channel.entity.js';
import { Monitor } from '../src/monitors/monitor.entity.js';
import { ChecksModule } from '../src/checks/checks.module.js';
import { IncidentsModule } from '../src/incidents/incidents.module.js';
import type { AlertEvent } from '../src/alerts/alert-message.js';
import { AlertOutboxService } from '../src/alerts/alert-outbox.service.js';
import { SloAlertService } from '../src/slo/slo-alert.service.js';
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

  /** A notification channel to link to monitors. */
  const channel = (target: string, type: ChannelType = 'webhook') =>
    dataSource
      .getRepository(NotificationChannel)
      .save({ name: `${PREFIX}${type}`, type, target, events: ['incident', 'degraded', 'slo'] });

  const createMonitor = (
    name: string,
    sloTarget: number | null = 99,
    overrides: Partial<Monitor> = {},
  ) =>
    dataSource.getRepository(Monitor).save(
      dataSource.getRepository(Monitor).create({
        name: `${PREFIX}${name}`,
        url: 'https://example.com',
        sloTarget,
        ...overrides,
      }),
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

  describe('burn-rate alerts', () => {
    const WEBHOOK = 'https://hooks.slack.com/services/T0/B0/x';
    const burst = range(10, 1, 1, (i) => i >= 3); // 3 of 10 checks failed in the last 10 minutes
    const levelOf = async (id: string) =>
      (await dataSource.getRepository(Monitor).findOneByOrFail({ id })).sloAlertLevel;
    /** The alert events in the outbox for one monitor, in order. */
    const eventsFor = async (id: string) =>
      (
        (await dataSource.query(
          `SELECT event FROM alert_outbox WHERE event -> 'monitor' ->> 'id' = $1 ORDER BY id`,
          [id],
        )) as { event: AlertEvent }[]
      ).map((r) => r.event);
    // Rows are only read here; nothing is sent to the fake Slack URL.
    beforeEach(() =>
      vi.spyOn(moduleRef.get(AlertOutboxService), 'kick').mockImplementation(() => {}),
    );
    afterEach(() => vi.restoreAllMocks());

    it('pages once when the budget burns fast, then sends the all-clear', async () => {
      const job = moduleRef.get(SloAlertService);
      const m = await createMonitor('alert', 99, { channels: [await channel(WEBHOOK, 'slack')] });
      await insertChecks(m.id, burst);

      await job.evaluate();
      await job.evaluate(); // no change: no second page

      expect(await levelOf(m.id)).toBe('PAGE');
      expect((await eventsFor(m.id)).map((e) => e.type)).toEqual(['slo.page']);
      expect((await eventsFor(m.id))[0].slo).toEqual({
        target: 99,
        window: '1h',
        burnRate: 30,
        budgetRemainingPct: -2900, // 3 failures against 0.1 allowed (1 % of 10 checks)
      });

      await dataSource.query('UPDATE check_results SET is_up = true WHERE monitor_id = $1', [m.id]);
      await job.evaluate();

      expect(await levelOf(m.id)).toBe('NONE');
      expect((await eventsFor(m.id)).map((e) => e.type)).toEqual(['slo.page', 'slo.recovered']);
    });

    it('tracks the level without channels, and clears it when the SLO is removed', async () => {
      const job = moduleRef.get(SloAlertService);
      const m = await createMonitor('silent');
      await insertChecks(m.id, burst);

      await job.evaluate();
      expect(await levelOf(m.id)).toBe('PAGE');

      await dataSource.getRepository(Monitor).update(m.id, { sloTarget: null });
      await job.evaluate();

      expect(await levelOf(m.id)).toBe('NONE');
      expect(await eventsFor(m.id)).toEqual([]);
    });
  });
});
