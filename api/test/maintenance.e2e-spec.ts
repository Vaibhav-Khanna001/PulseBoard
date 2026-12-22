// Integration test against PostgreSQL (pulseboard_test): maintenance windows
// stop checks at their exact start, move monitors in and out of MAINTENANCE,
// and appear on the status page without private monitors.
import { ConfigModule, ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import type { TestingModule } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DataSource, In, Like } from 'typeorm';
import { createDataSource, typeOrmOptions } from '../src/database.config.js';
import { Incident } from '../src/incidents/incident.entity.js';
import { MaintenanceModule } from '../src/maintenance/maintenance.module.js';
import { MaintenanceService } from '../src/maintenance/maintenance.service.js';
import type { ChannelType } from '../src/alerts/alert-message.js';
import { NotificationChannel } from '../src/channels/notification-channel.entity.js';
import { Monitor } from '../src/monitors/monitor.entity.js';
import { MonitorsModule } from '../src/monitors/monitors.module.js';
import { MonitorsService } from '../src/monitors/monitors.service.js';
import { StatsService } from '../src/stats/stats.service.js';

const PREFIX = 'maintenance-test-';
const minutesFromNow = (m: number) => new Date(Date.now() + m * 60_000).toISOString();

describe('MaintenanceService (PostgreSQL)', () => {
  let moduleRef: TestingModule;
  let maintenance: MaintenanceService;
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
        MaintenanceModule,
      ],
    }).compile();
    maintenance = moduleRef.get(MaintenanceService);
    dataSource = moduleRef.get(DataSource);
  });

  afterEach(async () => {
    await dataSource.query('DELETE FROM maintenance_windows');
    await dataSource.getRepository(Monitor).delete({ name: Like(`${PREFIX}%`) });
  });

  afterAll(() => moduleRef.close());

  const repo = () => dataSource.getRepository(Monitor);
  const createMonitor = (name: string, overrides: Partial<Monitor> = {}) =>
    repo().save(
      repo().create({
        name: `${PREFIX}${name}`,
        url: 'https://example.com',
        nextCheckAt: new Date(Date.now() - 60_000), // due
        ...overrides,
      }),
    );
  /** A notification channel to link to monitors. */
  const channel = (target: string, type: ChannelType = 'webhook') =>
    dataSource
      .getRepository(NotificationChannel)
      .save({ name: `${PREFIX}${type}`, type, target, events: ['incident', 'degraded', 'slo'] });

  const statusOf = async (id: string) => (await repo().findOneByOrFail({ id })).status;
  const claimed = async (ids: string[]) =>
    (await moduleRef.get(MonitorsService).claimDue(500)).filter((id) => ids.includes(id));

  it('stops checks and shows MAINTENANCE during a window, then restores the monitors', async () => {
    const down = await createMonitor('down', { status: 'DOWN', consecutiveFailures: 3 });
    const up = await createMonitor('up', { status: 'UP' });
    const other = await createMonitor('other', { status: 'UP' });
    await dataSource.getRepository(Incident).save({
      monitorId: down.id,
      startedAt: new Date(),
      cause: 'HTTP 500',
    });

    const window = await maintenance.create({
      title: 'Database upgrade',
      startsAt: minutesFromNow(-1),
      endsAt: minutesFromNow(60),
      monitorIds: [down.id, up.id],
    });

    expect(await statusOf(down.id)).toBe('MAINTENANCE');
    expect(await statusOf(up.id)).toBe('MAINTENANCE');
    expect(await statusOf(other.id)).toBe('UP');
    expect((await repo().findOneByOrFail({ id: down.id })).consecutiveFailures).toBe(0);
    expect(await claimed([down.id, up.id, other.id])).toEqual([other.id]);

    await maintenance.remove(window.id);

    // The open incident is still open, so the monitor is DOWN until a check succeeds.
    expect(await statusOf(down.id)).toBe('DOWN');
    expect(await statusOf(up.id)).toBe('PENDING');
    expect((await claimed([down.id, up.id])).sort()).toEqual([down.id, up.id].sort());
  });

  it('leaves monitors alone until a scheduled window starts, and paused ones always', async () => {
    const m = await createMonitor('later', { status: 'UP' });
    const paused = await createMonitor('paused', { status: 'PAUSED', isActive: false });
    await maintenance.create({
      title: 'Tomorrow',
      startsAt: minutesFromNow(24 * 60),
      endsAt: minutesFromNow(25 * 60),
      monitorIds: [m.id],
    });
    await maintenance.create({
      title: 'Now',
      startsAt: minutesFromNow(-1),
      endsAt: minutesFromNow(30),
      monitorIds: [paused.id],
    });

    expect(await statusOf(m.id)).toBe('UP');
    expect(await statusOf(paused.id)).toBe('PAUSED');
    expect(await claimed([m.id])).toEqual([m.id]);
  });

  it('lists windows with monitor names only, never other monitor fields', async () => {
    const m = await createMonitor('listed', {
      channels: [await channel('https://hooks.slack.com/services/T/B/secret', 'slack')],
    });
    await maintenance.create({
      title: 'Listed',
      startsAt: minutesFromNow(10),
      endsAt: minutesFromNow(20),
      monitorIds: [m.id],
    });

    const [listed] = await maintenance.list();
    expect(listed).toMatchObject({ title: 'Listed', monitors: [{ id: m.id, name: m.name }] });
    expect(Object.keys(listed.monitors[0]).sort()).toEqual(['id', 'name']);
    expect(JSON.stringify(listed)).not.toContain('secret');
  });

  it.each([
    [
      'ends before it starts',
      { startsAt: minutesFromNow(10), endsAt: minutesFromNow(5) },
      /after startsAt/,
    ],
    [
      'ends in the past',
      { startsAt: minutesFromNow(-20), endsAt: minutesFromNow(-10) },
      /in the future/,
    ],
    [
      'lasts over 30 days',
      { startsAt: minutesFromNow(0), endsAt: minutesFromNow(31 * 24 * 60) },
      /30 days/,
    ],
  ])('refuses a window that %s', async (_case, times, message) => {
    const m = await createMonitor('invalid');
    await expect(maintenance.create({ title: 'x', monitorIds: [m.id], ...times })).rejects.toThrow(
      message,
    );
  });

  it('refuses unknown monitors', async () => {
    await expect(
      maintenance.create({
        title: 'x',
        startsAt: minutesFromNow(1),
        endsAt: minutesFromNow(2),
        monitorIds: ['00000000-0000-4000-8000-000000000000'],
      }),
    ).rejects.toThrow('unknown monitor');
  });

  it('shows windows on the status page with public services only', async () => {
    const pub = await createMonitor('b-public', { status: 'UP' });
    const priv = await createMonitor('a-private', { status: 'UP', isPublic: false });
    const both = await maintenance.create({
      title: 'Mixed',
      startsAt: minutesFromNow(-1),
      endsAt: minutesFromNow(30),
      monitorIds: [pub.id, priv.id],
    });
    await maintenance.create({
      title: 'Private only',
      startsAt: minutesFromNow(5),
      endsAt: minutesFromNow(30),
      monitorIds: [priv.id],
    });

    const page = await moduleRef.get(StatsService).statusPage();

    expect(page.maintenance).toEqual([
      expect.objectContaining({ id: both.id, title: 'Mixed', services: [pub.name] }),
    ]);
    const mine = page.monitors.filter((m) => [pub.id, priv.id].includes(m.id));
    expect(mine).toEqual([expect.objectContaining({ id: pub.id, status: 'MAINTENANCE' })]);
    await repo().delete({ id: In([pub.id, priv.id]) });
  });
});
