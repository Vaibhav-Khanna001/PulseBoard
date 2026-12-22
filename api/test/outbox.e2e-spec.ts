import { createServer } from 'node:http';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import type { TestingModule } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DataSource, Like } from 'typeorm';
import type { AlertEvent } from '../src/alerts/alert-message.js';
import { AlertOutboxService } from '../src/alerts/alert-outbox.service.js';
import { AlertsService } from '../src/alerts/alerts.service.js';
import { MAX_ATTEMPTS } from '../src/alerts/outbox-policy.js';
import { verifySignature } from '../src/alerts/signature.js';
import { NotificationChannel } from '../src/channels/notification-channel.entity.js';
import type { AlertEventGroup } from '../src/channels/notification-channel.entity.js';
import { ChecksModule } from '../src/checks/checks.module.js';
import { createDataSource, typeOrmOptions } from '../src/database.config.js';
import { Monitor } from '../src/monitors/monitor.entity.js';

const PREFIX = 'outbox-e2e-';

interface OutboxRow {
  attempts: number;
  delivered: boolean;
  failed: boolean;
  statusCode: number | null;
  lastError: string | null;
  dueInSeconds: number;
}

describe('Alert outbox (PostgreSQL)', () => {
  let moduleRef: TestingModule;
  let dataSource: DataSource;
  let outbox: AlertOutboxService;
  let hook: Server;
  let hookUrl: string;
  /** Bodies the fake webhook received, and their raw text and headers. */
  let received: { event: string; monitor: { id: string } }[];
  let requests: { raw: string; headers: Record<string, string | string[] | undefined> }[];
  /** Status codes it answers with, one per request; then 204. */
  let answers: number[];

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
      ],
    }).compile();
    dataSource = moduleRef.get(DataSource);
    outbox = moduleRef.get(AlertOutboxService);

    hook = createServer((req, res) => {
      let raw = '';
      req.on('data', (chunk: Buffer) => (raw += chunk.toString()));
      req.on('end', () => {
        received.push(JSON.parse(raw) as { event: string; monitor: { id: string } });
        requests.push({ raw, headers: req.headers });
        res.writeHead(answers.shift() ?? 204).end();
      });
    });
    await new Promise<void>((resolve) => hook.listen(0, '127.0.0.1', resolve));
    hookUrl = `http://127.0.0.1:${(hook.address() as AddressInfo).port}/hook`;
  });

  beforeEach(() => {
    received = [];
    requests = [];
    answers = [];
  });

  afterEach(async () => {
    await dataSource.getRepository(Monitor).delete({ name: Like(`${PREFIX}%`) });
    await dataSource.getRepository(NotificationChannel).delete({ name: Like(`${PREFIX}%`) });
  });

  afterAll(async () => {
    await moduleRef.close();
    hook.closeAllConnections();
    hook.close();
  });

  const channel = (events: AlertEventGroup[] = ['incident', 'degraded', 'slo']) =>
    dataSource
      .getRepository(NotificationChannel)
      .save({ name: `${PREFIX}${events.join('+')}`, type: 'webhook', target: hookUrl, events });

  const monitorWith = async (channels: NotificationChannel[]) =>
    dataSource.getRepository(Monitor).save(
      dataSource.getRepository(Monitor).create({
        name: `${PREFIX}${Date.now()}`,
        url: 'https://example.com',
        channels,
      }),
    );

  const opened = (m: Monitor): AlertEvent => ({
    type: 'incident.opened',
    monitor: { id: m.id, name: m.name, url: m.url },
    cause: 'HTTP 500',
    startedAt: new Date(),
    resolvedAt: null,
    link: null,
  });

  const enqueue = (m: Monitor, group: AlertEventGroup = 'incident') =>
    dataSource.transaction((em) => outbox.enqueue(em, m.id, group, opened(m)));

  const rows = async (m: Monitor): Promise<OutboxRow[]> =>
    dataSource.query(
      `SELECT o.attempts, o.delivered_at IS NOT NULL AS delivered, o.failed_at IS NOT NULL AS failed,
              o.status_code AS "statusCode", o.last_error AS "lastError",
              extract(epoch FROM o.next_attempt_at - now())::float AS "dueInSeconds"
         FROM alert_outbox o
        WHERE o.event -> 'monitor' ->> 'id' = $1
        ORDER BY o.id`,
      [m.id],
    );

  /** Makes every pending row due now, as if its backoff had passed. */
  const makeDue = () =>
    dataSource.query(
      `UPDATE alert_outbox SET next_attempt_at = now() WHERE delivered_at IS NULL AND failed_at IS NULL`,
    );

  it('queues one row per subscribed channel, and none if the transaction rolls back', async () => {
    const m = await monitorWith([
      await channel(['incident']),
      await channel(['slo']),
      await channel(['incident', 'slo']),
    ]);

    await expect(
      dataSource.transaction(async (em) => {
        await outbox.enqueue(em, m.id, 'incident', opened(m));
        throw new Error('rolled back');
      }),
    ).rejects.toThrow('rolled back');
    expect(await rows(m)).toHaveLength(0);

    expect(await enqueue(m)).toBe(2); // the two channels that take incident alerts
    expect(await rows(m)).toHaveLength(2);
  });

  it('signs plain webhooks, and keeps one delivery id across retries', async () => {
    const secret = 'whsec_e2e';
    const ch = await channel();
    await dataSource.getRepository(NotificationChannel).update(ch.id, { signingSecret: secret });
    const m = await monitorWith([ch]);
    await enqueue(m);
    answers = [500];

    await outbox.dispatch();
    await makeDue();
    await outbox.dispatch();

    expect(requests).toHaveLength(2);
    const [first, second] = requests;
    expect(first.headers['x-pulseboard-event']).toBe('incident.opened');
    expect(first.headers['x-pulseboard-delivery']).toMatch(/^\d+$/); // the outbox row id
    expect(second.headers['x-pulseboard-delivery']).toBe(first.headers['x-pulseboard-delivery']);
    for (const r of requests) {
      expect(verifySignature(secret, r.raw, r.headers['x-pulseboard-signature'] as string)).toBe(
        true,
      );
    }
  });

  it('delivers a due alert once and records the result', async () => {
    const m = await monitorWith([await channel()]);
    await enqueue(m);

    expect(await outbox.dispatch()).toBe(1);
    expect(received).toEqual([expect.objectContaining({ event: 'incident.opened' })]);
    expect(await rows(m)).toEqual([
      expect.objectContaining({ attempts: 1, delivered: true, statusCode: 204, lastError: null }),
    ]);

    expect(await outbox.dispatch()).toBe(0);
    expect(received).toHaveLength(1);
  });

  it('retries a transient failure after a backoff, then delivers', async () => {
    const m = await monitorWith([await channel()]);
    await enqueue(m);
    answers = [500];

    await outbox.dispatch();
    const [failedOnce] = await rows(m);
    expect(failedOnce).toMatchObject({ attempts: 1, delivered: false, failed: false });
    expect(failedOnce).toMatchObject({ statusCode: 500, lastError: 'HTTP 500' });
    expect(failedOnce.dueInSeconds).toBeGreaterThan(5); // 10 s backoff
    expect(failedOnce.dueInSeconds).toBeLessThanOrEqual(10);

    expect(await outbox.dispatch()).toBe(0); // not due yet
    await makeDue();
    await outbox.dispatch();
    expect(await rows(m)).toEqual([expect.objectContaining({ attempts: 2, delivered: true })]);
    expect(received).toHaveLength(2);
  });

  it('gives up at once on a permanent error, and after the last attempt on transient ones', async () => {
    const gone = await monitorWith([await channel()]);
    await enqueue(gone);
    answers = [404];
    await outbox.dispatch();
    expect(await rows(gone)).toEqual([
      expect.objectContaining({ attempts: 1, failed: true, statusCode: 404 }),
    ]);

    const flaky = await monitorWith([await channel()]);
    await enqueue(flaky);
    answers = Array.from({ length: MAX_ATTEMPTS }, () => 503);
    for (let i = 0; i < MAX_ATTEMPTS; i++) {
      await makeDue();
      await outbox.dispatch();
    }
    expect(await rows(flaky)).toEqual([
      expect.objectContaining({ attempts: MAX_ATTEMPTS, failed: true, lastError: 'HTTP 503' }),
    ]);
  });

  it('hands each alert to exactly one of two dispatchers running at once', async () => {
    const m = await monitorWith([await channel()]);
    for (let i = 0; i < 20; i++) await enqueue(m);
    const other = new AlertOutboxService(dataSource, moduleRef.get(AlertsService));

    const [a, b] = await Promise.all([outbox.dispatch(), other.dispatch()]);

    expect(a + b).toBe(20);
    expect(received).toHaveLength(20);
    expect((await rows(m)).every((r) => r.delivered && r.attempts === 1)).toBe(true);
  });

  it('retries an alert whose dispatcher died mid-send once its lease runs out', async () => {
    const m = await monitorWith([await channel()]);
    await enqueue(m);
    // A dispatcher claimed it (attempt 1, leased a minute ahead) and then crashed.
    await dataSource.query(
      `UPDATE alert_outbox SET attempts = 1, next_attempt_at = now() + interval '1 minute'`,
    );
    expect(await outbox.dispatch()).toBe(0);

    await dataSource.query(`UPDATE alert_outbox SET next_attempt_at = now() - interval '1 second'`);
    await outbox.dispatch();
    expect(await rows(m)).toEqual([expect.objectContaining({ attempts: 2, delivered: true })]);
  });

  it('drops pending alerts with their channel, and deletes finished ones after a week', async () => {
    const ch = await channel();
    const m = await monitorWith([ch]);
    await enqueue(m);
    await enqueue(m);
    await outbox.dispatch(1); // one delivered, one still pending
    await dataSource.query(
      `UPDATE alert_outbox SET delivered_at = now() - interval '8 days' WHERE delivered_at IS NOT NULL`,
    );
    expect(await outbox.purge()).toBeGreaterThanOrEqual(1);
    expect(await rows(m)).toEqual([expect.objectContaining({ delivered: false })]);

    await dataSource.getRepository(NotificationChannel).delete({ id: ch.id });
    expect(await rows(m)).toEqual([]);
  });
});
