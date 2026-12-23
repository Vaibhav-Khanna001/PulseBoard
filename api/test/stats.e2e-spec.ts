// Integration test against PostgreSQL (pulseboard_test): inserts known check
// results and asserts the exact numbers the analytics SQL must produce.
import { ConfigModule, ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import type { TestingModule } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DataSource, Like } from 'typeorm';
import { CheckResult } from '../src/checks/check-result.entity.js';
import { ChecksModule } from '../src/checks/checks.module.js';
import { createDataSource, typeOrmOptions } from '../src/database.config.js';
import { Incident } from '../src/incidents/incident.entity.js';
import { IncidentsModule } from '../src/incidents/incidents.module.js';
import { IncidentsService } from '../src/incidents/incidents.service.js';
import { Monitor } from '../src/monitors/monitor.entity.js';
import type { MonitorStatus } from '../src/monitors/monitor.types.js';
import { RollupService } from '../src/stats/rollup.service.js';
import { StatsModule } from '../src/stats/stats.module.js';
import { StatsService } from '../src/stats/stats.service.js';

const PREFIX = 'stats-test-';
const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000);

describe('StatsService (PostgreSQL)', () => {
  let moduleRef: TestingModule;
  let stats: StatsService;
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
      ],
    }).compile();
    stats = moduleRef.get(StatsService);
    dataSource = moduleRef.get(DataSource);
  });

  afterEach(async () => {
    await dataSource.getRepository(Monitor).delete({ name: Like(`${PREFIX}%`) });
  });

  afterAll(() => moduleRef.close());

  const createMonitor = (name: string, overrides: Partial<Monitor> = {}) =>
    dataSource
      .getRepository(Monitor)
      .save(
        dataSource
          .getRepository(Monitor)
          .create({ name: `${PREFIX}${name}`, url: 'https://example.com', ...overrides }),
      );

  /** Inserts checks with explicit timestamps (checkedAt is normally set by the database). */
  const insertChecks = (
    monitorId: string,
    checks: { minutesAgo: number; isUp: boolean; ms?: number }[],
  ) =>
    dataSource
      .createQueryBuilder()
      .insert()
      .into(CheckResult)
      .values(
        checks.map((c) => ({
          monitorId,
          checkedAt: minutesAgo(c.minutesAgo),
          isUp: c.isUp,
          statusCode: c.isUp ? 200 : 500,
          responseTimeMs: c.ms ?? null,
          error: c.isUp ? null : 'HTTP 500',
        })),
      )
      .execute();

  describe('monitorStats', () => {
    it('computes uptime, average and p95 from successful checks only', async () => {
      const m = await createMonitor('summary');
      // 8 successes at 100..800 ms and 2 failures, all within the last hour.
      await insertChecks(m.id, [
        ...[100, 200, 300, 400, 500, 600, 700, 800].map((ms, i) => ({
          minutesAgo: 5 + i,
          isUp: true,
          ms,
        })),
        { minutesAgo: 20, isUp: false, ms: 5000 },
        { minutesAgo: 21, isUp: false },
      ]);

      const result = await stats.monitorStats(m.id, '1h');

      expect(result).toMatchObject({
        range: '1h',
        totalChecks: 10,
        uptimePct: 80,
        avgMs: 450, // failures' latency is ignored
        p95Ms: 765, // percentile_cont interpolates: 700 + 0.65 * 100
        p50Ms: 450,
        p99Ms: 793,
      });
      // One check per one-minute bucket: each bucket's percentiles are that check.
      expect(result.series.find((p) => p.checks === 1 && p.avgMs === 100)).toMatchObject({
        p50Ms: 100,
        p95Ms: 100,
        p99Ms: 100,
      });
    });

    it('only counts checks inside the range', async () => {
      const m = await createMonitor('window');
      await insertChecks(m.id, [
        { minutesAgo: 10, isUp: true, ms: 100 },
        { minutesAgo: 90, isUp: false }, // outside 1h, inside 24h
      ]);

      expect(await stats.monitorStats(m.id, '1h')).toMatchObject({ totalChecks: 1, uptimePct: 100 });
      expect(await stats.monitorStats(m.id, '24h')).toMatchObject({ totalChecks: 2, uptimePct: 50 });
    });

    it('groups the series into buckets, oldest first', async () => {
      const m = await createMonitor('series');
      await insertChecks(m.id, [
        { minutesAgo: 30, isUp: true, ms: 100 },
        { minutesAgo: 30, isUp: false },
        { minutesAgo: 10, isUp: true, ms: 300 },
      ]);

      const { series } = await stats.monitorStats(m.id, '1h');

      expect(series).toHaveLength(2);
      expect(series[0]).toMatchObject({ avgMs: 100, uptimePct: 50, checks: 2 });
      expect(series[1]).toMatchObject({ avgMs: 300, uptimePct: 100, checks: 1 });
      expect(series[0].bucket.getTime()).toBeLessThan(series[1].bucket.getTime());
      expect(series[0].bucket.getUTCSeconds()).toBe(0); // aligned to whole minutes
    });

    it('returns nulls, not zeros, when there are no checks', async () => {
      const m = await createMonitor('empty');
      expect(await stats.monitorStats(m.id, '24h')).toEqual({
        range: '24h',
        totalChecks: 0,
        uptimePct: null,
        avgMs: null,
        p95Ms: null,
        p50Ms: null,
        p99Ms: null,
        series: [],
      });
    });
  });

  describe('30d and 90d, from hourly roll-ups', () => {
    const DAY = 24 * 60;

    it('gives exact counts, uptime and average, and p95 from the histograms', async () => {
      const m = await createMonitor('rollup-range');
      // From noon UTC 10 days ago, so the 100 minutes never straddle a daily bucket:
      // 98 up at 100..197 ms and 2 down; 40 days ago: one more up check.
      const now = new Date();
      const noon = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 10, 12);
      const start = (now.getTime() - noon) / 60_000;
      await insertChecks(m.id, [
        ...Array.from({ length: 98 }, (_, i) => ({
          minutesAgo: start - i,
          isUp: true,
          ms: 100 + i,
        })),
        { minutesAgo: start - 98, isUp: false },
        { minutesAgo: start - 99, isUp: false },
        { minutesAgo: 40 * DAY, isUp: true, ms: 30 },
      ]);
      await dataSource.query('DELETE FROM check_rollups_hourly'); // roll-ups resume from the newest hour
      await moduleRef.get(RollupService).rollUp();

      const month = await stats.monitorStats(m.id, '30d');
      expect(month).toMatchObject({ range: '30d', totalChecks: 100, uptimePct: 98, avgMs: 149 });
      // Exact p95 is 193 ms; the samples fill the [100, 150) and [150, 200) buckets.
      expect(month.p95Ms).toBeGreaterThanOrEqual(190);
      expect(month.p95Ms).toBeLessThanOrEqual(200);
      expect(month.series.reduce((n, p) => n + p.checks, 0)).toBe(100);
      // Exact p50 is 148.5 ms and p99 196 ms; the estimates land in the right buckets.
      expect(month.p50Ms).toBeGreaterThanOrEqual(140);
      expect(month.p50Ms).toBeLessThanOrEqual(155);
      expect(month.p99Ms).toBeGreaterThanOrEqual(190);
      expect(month.p99Ms).toBeLessThanOrEqual(200);
      for (const point of month.series) {
        expect(point.p50Ms).not.toBeNull();
        expect(point.p50Ms!).toBeLessThanOrEqual(point.p95Ms!);
        expect(point.p95Ms!).toBeLessThanOrEqual(point.p99Ms!);
      }

      const quarter = await stats.monitorStats(m.id, '90d');
      expect(quarter).toMatchObject({ totalChecks: 101, avgMs: 147 }); // (14553 + 30) / 99
      expect(quarter.series).toHaveLength(2); // one bucket per day with data

      // The 7-day range still reads raw checks, which this monitor has none of.
      expect(await stats.monitorStats(m.id, '7d')).toMatchObject({ totalChecks: 0 });
    });

    it('gives the status page 90 UTC days per monitor, oldest first, null when empty', async () => {
      const m = await createMonitor('rollup-daily');
      const now = new Date();
      const today = now.toISOString().slice(0, 10);
      // Noon UTC three days ago, so the two checks never straddle midnight.
      const noon = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 3, 12);
      const threeDaysAgo = new Date(noon).toISOString().slice(0, 10);
      const ago = (Date.now() - noon) / 60_000;
      await insertChecks(m.id, [
        { minutesAgo: ago, isUp: true, ms: 10 },
        { minutesAgo: ago - 1, isUp: false },
        { minutesAgo: 0, isUp: true, ms: 10 },
      ]);
      await dataSource.query('DELETE FROM check_rollups_hourly');
      await moduleRef.get(RollupService).rollUp();

      const { days, uptimePct } = (await stats.dailyUptime([m.id])).get(m.id)!;
      expect(days).toHaveLength(90);
      expect(days.at(-1)).toEqual({ date: today, uptimePct: 100 });
      expect(days.find((d) => d.date === threeDaysAgo)).toEqual({
        date: threeDaysAgo,
        uptimePct: 50,
      });
      expect(days.filter((d) => d.uptimePct !== null)).toHaveLength(2);
      expect(uptimePct).toBe(66.67);
    });

    it('returns nulls, not zeros, without roll-ups', async () => {
      const m = await createMonitor('rollup-empty');
      expect(await stats.monitorStats(m.id, '90d')).toEqual({
        range: '90d',
        totalChecks: 0,
        uptimePct: null,
        avgMs: null,
        p95Ms: null,
        p50Ms: null,
        p99Ms: null,
        series: [],
      });
    });
  });

  it('lists recent checks newest first, up to the limit', async () => {
    const m = await createMonitor('recent');
    await insertChecks(m.id, [
      { minutesAgo: 3, isUp: true, ms: 1 },
      { minutesAgo: 2, isUp: true, ms: 2 },
      { minutesAgo: 1, isUp: false },
    ]);

    const checks = await stats.recentChecks(m.id, 2);

    expect(checks.map((c) => c.isUp)).toEqual([false, true]);
    expect(typeof checks[0].id).toBe('string');
  });

  it('reports incident durations, counting ongoing ones up to now', async () => {
    const m = await createMonitor('incidents');
    await dataSource.getRepository(Incident).insert([
      { monitorId: m.id, startedAt: minutesAgo(60), resolvedAt: minutesAgo(50), cause: 'HTTP 500' },
      { monitorId: m.id, startedAt: minutesAgo(5), resolvedAt: null, cause: 'ECONNREFUSED' },
    ]);

    const [ongoing, resolved] = await stats.incidents(m.id);

    expect(ongoing).toMatchObject({ cause: 'ECONNREFUSED', resolvedAt: null });
    expect(ongoing.durationSeconds).toBeGreaterThanOrEqual(299);
    expect(resolved).toMatchObject({ cause: 'HTTP 500', durationSeconds: 600 });
  });

  it('returns the last N results per monitor, oldest first, in one query', async () => {
    const a = await createMonitor('a');
    const b = await createMonitor('b');
    await insertChecks(a.id, [
      { minutesAgo: 4, isUp: true },
      { minutesAgo: 3, isUp: false },
      { minutesAgo: 2, isUp: true },
      { minutesAgo: 1, isUp: false },
    ]);

    const recent = await stats.recentByMonitor([a.id, b.id], 3);

    expect(recent.get(a.id)).toEqual([false, true, false]);
    expect(recent.get(b.id)).toEqual([]); // no checks yet
  });

  it('computes 24h uptime for many monitors at once', async () => {
    const a = await createMonitor('up');
    const b = await createMonitor('half');
    const c = await createMonitor('none');
    await insertChecks(a.id, [{ minutesAgo: 1, isUp: true }]);
    await insertChecks(b.id, [
      { minutesAgo: 1, isUp: true },
      { minutesAgo: 2, isUp: false },
      { minutesAgo: 60 * 25, isUp: false }, // older than 24h
    ]);

    const uptime = await stats.uptime24h([a.id, b.id, c.id]);

    expect(uptime.get(a.id)).toBe(100);
    expect(uptime.get(b.id)).toBe(50);
    expect(uptime.has(c.id)).toBe(false);
  });

  describe('statusPage', () => {
    const statusOf = async (ids: string[]) => {
      const page = await stats.statusPage();
      return { overall: page.overall, monitors: page.monitors.filter((m) => ids.includes(m.id)) };
    };

    it('shows only public, active monitors, and never their URLs', async () => {
      const shown = await createMonitor('shown', { status: 'UP' });
      const hidden = await createMonitor('hidden', { isPublic: false });
      const paused = await createMonitor('paused', { isActive: false, status: 'PAUSED' });

      const page = await statusOf([shown.id, hidden.id, paused.id]);

      expect(page.monitors.map((m) => m.id)).toEqual([shown.id]);
      expect(Object.keys(page.monitors[0]).sort()).toEqual(
        ['days', 'groupName', 'id', 'lastCheckedAt', 'name', 'recent', 'status', 'uptime24h', 'uptime90d'].sort(),
      );
      expect(JSON.stringify(page)).not.toContain('example.com');
    });

    it('reports when each monitor was last checked, or null if never', async () => {
      const at = new Date('2027-01-01T10:00:00Z');
      const checked = await createMonitor('last-checked', { lastCheckedAt: at });
      const never = await createMonitor('never-checked');

      const page = await statusOf([checked.id, never.id]);
      const byId = new Map(page.monitors.map((m) => [m.id, m]));

      expect(byId.get(checked.id)?.lastCheckedAt?.toISOString()).toBe(at.toISOString());
      expect(byId.get(never.id)?.lastCheckedAt).toBeNull();
    });

    it('lists monitors by group, then name, with ungrouped ones last', async () => {
      const loose = await createMonitor('a-loose');
      const web2 = await createMonitor('z-web', { groupName: 'Web' });
      const api = await createMonitor('m-api', { groupName: 'API' });
      const web1 = await createMonitor('b-web', { groupName: 'Web' });

      const page = await statusOf([loose.id, web2.id, api.id, web1.id]);

      expect(page.monitors.map((m) => [m.groupName, m.id])).toEqual([
        ['API', api.id],
        ['Web', web1.id],
        ['Web', web2.id],
        [null, loose.id],
      ]);
    });

    it('pages public incidents newest first, with updates and without causes', async () => {
      const shown = await createMonitor('history', { groupName: 'Web' });
      const hidden = await createMonitor('history-private', { isPublic: false });
      const incidents = dataSource.getRepository(Incident);
      const [old, mid, recent] = await incidents.save(
        [30, 20, 10].map((m) => ({
          monitorId: shown.id,
          startedAt: minutesAgo(m),
          resolvedAt: m > 10 ? minutesAgo(m - 1) : null, // one open incident per monitor
          cause: 'ECONNREFUSED 10.0.0.5:5432',
        })),
      );
      await incidents.save({ monitorId: hidden.id, startedAt: minutesAgo(5), cause: 'x' });
      await moduleRef.get(IncidentsService).addUpdate(mid.id, {
        status: 'IDENTIFIED',
        message: 'Database failover.',
      });

      const first = await stats.incidentHistory(2);
      expect(first.incidents.map((i) => i.id)).toEqual([recent.id, mid.id]);
      expect(first.incidents[1]).toMatchObject({
        monitorName: shown.name,
        groupName: 'Web',
        updates: [expect.objectContaining({ status: 'IDENTIFIED', message: 'Database failover.' })],
      });
      expect(JSON.stringify(first)).not.toMatch(/ECONNREFUSED|cause/);
      expect(first.nextBefore).toBe(mid.startedAt.toISOString());

      const second = await stats.incidentHistory(2, first.nextBefore!);
      expect(second).toMatchObject({ incidents: [{ id: old.id }], nextBefore: null });
    });

    it.each<[MonitorStatus[], string]>([
      [['UP', 'UP'], 'OPERATIONAL'],
      [['UP', 'DOWN'], 'PARTIAL_OUTAGE'],
      [['DOWN', 'DOWN'], 'MAJOR_OUTAGE'],
    ])('reports %j as %s', async (statuses, overall) => {
      for (const [i, status] of statuses.entries()) await createMonitor(`overall-${i}`, { status });
      expect((await stats.statusPage()).overall).toBe(overall);
    });
  });
});
