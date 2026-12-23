// Integration test against the real PostgreSQL (docker compose up -d db) and a
// local HTTP server whose response we control. Covers the whole recording path:
// check result, status change and incident lifecycle, written in one transaction.
import { createServer } from 'node:http';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import type { TestingModule } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DataSource, Like } from 'typeorm';
import { AlertOutboxService } from '../src/alerts/alert-outbox.service.js';
import { CheckRunnerService } from '../src/checks/check-runner.service.js';
import { CheckResult } from '../src/checks/check-result.entity.js';
import { ChecksModule } from '../src/checks/checks.module.js';
import { createDataSource, typeOrmOptions } from '../src/database.config.js';
import { Incident } from '../src/incidents/incident.entity.js';
import { IncidentsModule } from '../src/incidents/incidents.module.js';
import type { ChannelType } from '../src/alerts/alert-message.js';
import { NotificationChannel } from '../src/channels/notification-channel.entity.js';
import { Monitor } from '../src/monitors/monitor.entity.js';

const PREFIX = 'check-runner-test-';

describe('CheckRunnerService.runAndRecord (PostgreSQL)', () => {
  let moduleRef: TestingModule;
  let runner: CheckRunnerService;
  let dataSource: DataSource;
  let server: Server;
  let url: string;
  let nextStatus = 200; // what the fake endpoint answers next
  let nextDelayMs = 0; // and how long it takes
  let outbox: AlertOutboxService;
  let hookServer: Server;
  let hookUrl: string;
  let received: Record<string, unknown>[]; // alert bodies the fake webhook got

  beforeAll(async () => {
    server = createServer((_req, res) => {
      setTimeout(() => res.writeHead(nextStatus).end(), nextDelayMs);
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;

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
      ],
    }).compile();
    runner = moduleRef.get(CheckRunnerService);
    dataSource = moduleRef.get(DataSource);
    outbox = moduleRef.get(AlertOutboxService);

    hookServer = createServer((req, res) => {
      let raw = '';
      req.on('data', (chunk: Buffer) => (raw += chunk.toString()));
      req.on('end', () => {
        received.push(JSON.parse(raw) as Record<string, unknown>);
        res.writeHead(204).end();
      });
    });
    await new Promise<void>((resolve) => hookServer.listen(0, '127.0.0.1', resolve));
    hookUrl = `http://127.0.0.1:${(hookServer.address() as AddressInfo).port}/hook`;
  });

  beforeEach(() => {
    received = [];
    nextStatus = 200;
    nextDelayMs = 0;
  });

  afterEach(async () => {
    await dataSource.getRepository(Monitor).delete({ name: Like(`${PREFIX}%`) });
    // Their outbox rows go with them.
    await dataSource.getRepository(NotificationChannel).delete({ name: Like(`${PREFIX}%`) });
  });

  afterAll(async () => {
    await moduleRef.close();
    server.closeAllConnections();
    server.close();
    hookServer.closeAllConnections();
    hookServer.close();
  });

  const createMonitor = (overrides: Partial<Monitor> = {}) =>
    dataSource.getRepository(Monitor).save(
      dataSource.getRepository(Monitor).create({
        name: `${PREFIX}${Date.now()}`,
        url,
        failureThreshold: 2,
        ...overrides,
      }),
    );

  /** A notification channel to link to monitors. */
  const channel = (target: string, type: ChannelType = 'webhook') =>
    dataSource
      .getRepository(NotificationChannel)
      .save({ name: `${PREFIX}${type}`, type, target, events: ['incident', 'degraded', 'slo'] });

  const reload = (id: string) => dataSource.getRepository(Monitor).findOneByOrFail({ id });
  const incidents = (monitorId: string) =>
    dataSource.getRepository(Incident).find({ where: { monitorId }, order: { startedAt: 'ASC' } });

  it('records the check and marks a healthy monitor UP', async () => {
    const m = await createMonitor();
    nextStatus = 200;

    const check = await runner.runAndRecord(m.id);

    expect(check).toMatchObject({ monitorId: m.id, isUp: true, statusCode: 200 });
    expect(await reload(m.id)).toMatchObject({
      status: 'UP',
      consecutiveFailures: 0,
      lastResponseTimeMs: check?.responseTimeMs,
    });
  });

  it('records checks of other monitor types through the same path', async () => {
    const port = (server.address() as AddressInfo).port;
    const tcp = await createMonitor({ type: 'TCP', url: `127.0.0.1:${port}` });
    expect(await runner.runAndRecord(tcp.id)).toMatchObject({ isUp: true, statusCode: null });
    expect(await reload(tcp.id)).toMatchObject({ status: 'UP' });

    const beat = await createMonitor({ type: 'HEARTBEAT', url: '', failureThreshold: 1 });
    expect(await runner.runAndRecord(beat.id)).toMatchObject({
      isUp: false,
      error: 'No heartbeat received yet',
    });
    expect(await reload(beat.id)).toMatchObject({ status: 'DOWN' });
    expect(await incidents(beat.id)).toHaveLength(1);
  });

  it('opens one incident after the threshold and resolves it on recovery', async () => {
    const m = await createMonitor();
    nextStatus = 500;

    await runner.runAndRecord(m.id); // failure 1: under threshold
    expect((await reload(m.id)).status).toBe('PENDING');
    expect(await incidents(m.id)).toHaveLength(0);

    await runner.runAndRecord(m.id); // failure 2: DOWN, incident opens
    await runner.runAndRecord(m.id); // failure 3: still DOWN, no new incident
    expect(await reload(m.id)).toMatchObject({ status: 'DOWN', consecutiveFailures: 3 });
    const open = await incidents(m.id);
    expect(open).toHaveLength(1);
    expect(open[0]).toMatchObject({ resolvedAt: null, cause: 'HTTP 500' });

    nextStatus = 200;
    await runner.runAndRecord(m.id); // recovery: incident resolves
    expect(await reload(m.id)).toMatchObject({ status: 'UP', consecutiveFailures: 0 });
    const [resolved] = await incidents(m.id);
    expect(resolved.resolvedAt).toBeInstanceOf(Date);

    const checks = await dataSource.getRepository(CheckResult).countBy({ monitorId: m.id });
    expect(checks).toBe(4);
  });

  it('opens exactly one incident when many failing checks finish at once', async () => {
    const m = await createMonitor({ failureThreshold: 1 });
    nextStatus = 503;

    await Promise.all(Array.from({ length: 10 }, () => runner.runAndRecord(m.id)));

    expect(await incidents(m.id)).toHaveLength(1);
    expect(await reload(m.id)).toMatchObject({ status: 'DOWN', consecutiveFailures: 10 });
  });

  it('sends an alert when an incident opens and when it resolves', async () => {
    const m = await createMonitor({ channels: [await channel(hookUrl)] });
    const kick = vi.spyOn(outbox, 'kick');

    nextStatus = 500;
    await runner.runAndRecord(m.id); // under threshold: no alert
    await outbox.dispatch(); // waits for a batch already started by the runner
    expect(received).toHaveLength(0);

    await runner.runAndRecord(m.id); // DOWN: incident opens
    await runner.runAndRecord(m.id); // still DOWN: no second alert
    await outbox.dispatch(); // waits for a batch already started by the runner
    expect(received).toHaveLength(1);
    expect(kick).toHaveBeenCalledTimes(1); // the runner sends at once, not at the next tick
    kick.mockRestore();
    expect(received[0]).toMatchObject({
      event: 'incident.opened',
      monitor: { id: m.id, name: m.name, url },
      incident: { cause: 'HTTP 500', resolvedAt: null, durationSeconds: null },
    });

    nextStatus = 200;
    await runner.runAndRecord(m.id); // recovery
    await runner.runAndRecord(m.id); // still UP: no alert
    await outbox.dispatch(); // waits for a batch already started by the runner
    expect(received).toHaveLength(2);
    const [incident] = await incidents(m.id);
    expect(received[1]).toMatchObject({
      event: 'incident.resolved',
      incident: {
        cause: 'HTTP 500',
        startedAt: incident.startedAt.toISOString(),
        resolvedAt: incident.resolvedAt?.toISOString(),
        durationSeconds: expect.any(Number),
      },
    });
  });

  it('sends no alert for a monitor without channels', async () => {
    const m = await createMonitor({ failureThreshold: 1 });
    nextStatus = 500;
    await runner.runAndRecord(m.id);
    await outbox.dispatch(); // waits for a batch already started by the runner

    expect(await incidents(m.id)).toHaveLength(1);
    expect(received).toHaveLength(0);
  });

  it('still records the check when the webhook is unreachable', async () => {
    const unreachable = 'http://127.0.0.1:59999/hook';
    const m = await createMonitor({ failureThreshold: 1, channels: [await channel(unreachable)] });
    nextStatus = 500;

    const check = await runner.runAndRecord(m.id);
    await outbox.dispatch(); // waits for a batch already started by the runner

    expect(check).toMatchObject({ isUp: false, statusCode: 500 });
    expect(await reload(m.id)).toMatchObject({ status: 'DOWN' });
    expect(await incidents(m.id)).toHaveLength(1);
  });

  it('marks a slow monitor DEGRADED without an incident, and UP again when fast', async () => {
    const incidentsOnly = await channel(`${hookUrl}?incidents-only`);
    await dataSource.getRepository(NotificationChannel).update(incidentsOnly.id, {
      events: ['incident'],
    });
    const m = await createMonitor({
      degradedThresholdMs: 50,
      channels: [await channel(hookUrl), incidentsOnly],
    });
    nextDelayMs = 120;
    await runner.runAndRecord(m.id);
    expect(await dataSource.getRepository(Monitor).findOneBy({ id: m.id })).toMatchObject({
      status: 'UP',
      consecutiveSlow: 1,
    });
    await runner.runAndRecord(m.id);
    expect(await dataSource.getRepository(Monitor).findOneBy({ id: m.id })).toMatchObject({
      status: 'DEGRADED',
      consecutiveSlow: 2,
    });
    expect(await dataSource.getRepository(Incident).countBy({ monitorId: m.id })).toBe(0);

    nextDelayMs = 0;
    await runner.runAndRecord(m.id);
    expect(await dataSource.getRepository(Monitor).findOneBy({ id: m.id })).toMatchObject({
      status: 'UP',
      consecutiveSlow: 0,
    });
    await outbox.dispatch(); // waits for a batch already started by the runner
    // Its own kind of alert, not an incident, and only to channels that take it.
    // Sorted: alerts sent in one batch may arrive in either order.
    expect(received.map((r) => [r.event, r.text]).sort()).toEqual([
      ['degraded.resolved', expect.stringMatching(/is responding normally again$/)],
      ['degraded.started', expect.stringMatching(/is slow: responses took \d+ ms, over 50 ms$/)],
    ]);
  });

  it('returns null for a monitor that no longer exists', async () => {
    expect(await runner.runAndRecord('00000000-0000-4000-8000-000000000000')).toBeNull();
  });
});
