// Live events end to end: NOTIFY inside a transaction, LISTEN in the API, Server-Sent Events over HTTP.
import { createServer } from 'node:http';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { firstValueFrom, filter, timeout } from 'rxjs';
import { DataSource, Like } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { CheckRunnerService } from '../src/checks/check-runner.service.js';
import { EventsService } from '../src/events/events.service.js';
import { publish } from '../src/events/live-event.js';
import type { LiveEvent } from '../src/events/live-event.js';
import { Monitor } from '../src/monitors/monitor.entity.js';

const PREFIX = 'events-e2e-';

describe('Live events (PostgreSQL LISTEN/NOTIFY and SSE)', () => {
  let app: INestApplication;
  let events: EventsService;
  let dataSource: DataSource;
  let base: string;
  let target: Server;
  let targetUrl: string;

  const change = (monitorId: string): LiveEvent => ({
    type: 'check',
    monitorId,
    name: `${PREFIX}${monitorId}`,
    status: 'DOWN',
    previousStatus: 'UP',
  });
  const next = (monitorId: string, ms = 3000) =>
    firstValueFrom(
      events.events$.pipe(
        filter((e) => e.monitorId === monitorId),
        timeout(ms),
      ),
    );

  beforeAll(async () => {
    target = createServer((_req, res) => res.writeHead(200).end('ok'));
    await new Promise<void>((resolve) => target.listen(0, '127.0.0.1', resolve));
    targetUrl = `http://127.0.0.1:${(target.address() as AddressInfo).port}/`;

    process.env.EVENTS_ALLOWED_ORIGIN = 'https://site.example';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.listen(0, '127.0.0.1');
    base = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}/api`;
    events = app.get(EventsService);
    dataSource = app.get(DataSource);
    for (let i = 0; i < 50 && !events.listening; i++) await new Promise((r) => setTimeout(r, 100));
  });

  afterAll(async () => {
    await dataSource.getRepository(Monitor).delete({ name: Like(`${PREFIX}%`) });
    await app.close();
    await new Promise((resolve) => target.close(resolve));
    delete process.env.EVENTS_ALLOWED_ORIGIN;
  });

  it('listens on its own connection', () => {
    expect(events.listening).toBe(true);
  });

  it('delivers an event when its transaction commits', async () => {
    const received = next('committed');
    await dataSource.transaction((em) => publish(em, change('committed')));
    await expect(received).resolves.toMatchObject({ monitorId: 'committed', previousStatus: 'UP' });
  });

  it('never delivers an event from a rolled-back transaction', async () => {
    const rolledBack = next('rolled-back', 1500);
    await expect(
      dataSource.transaction(async (em) => {
        await publish(em, change('rolled-back'));
        throw new Error('roll back');
      }),
    ).rejects.toThrow('roll back');
    await expect(rolledBack).rejects.toThrow(/timeout/i);
  });

  it('publishes a status change when a real check is recorded', async () => {
    const monitor = await dataSource
      .getRepository(Monitor)
      .save({
        name: `${PREFIX}real`,
        url: targetUrl,
        nextCheckAt: new Date(Date.now() + 3_600_000),
      });
    const received = next(monitor.id);
    await app.get(CheckRunnerService).runAndRecord(monitor.id);
    await expect(received).resolves.toEqual({
      type: 'check',
      monitorId: monitor.id,
      name: `${PREFIX}real`,
      status: 'UP',
      previousStatus: 'PENDING',
    });
  });

  it('streams ready and then check events to a browser over SSE', async () => {
    const abort = new AbortController();
    const res = await fetch(`${base}/events`, { signal: abort.signal });
    expect(res.headers.get('content-type')).toMatch(/^text\/event-stream/);
    const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
    let text = '';
    const readUntil = async (pattern: RegExp) => {
      while (!pattern.test(text)) {
        const { value, done } = await reader.read();
        if (done) throw new Error(`stream ended before ${pattern}`);
        text += value;
      }
    };
    try {
      await readUntil(/event: ready/);
      await dataSource.transaction((em) => publish(em, change('over-sse')));
      // Nest numbers each message, so an id: line sits between event: and data:.
      await readUntil(/event: check\n(?:\w+: [^\n]*\n)*data: [^\n]*"monitorId":"over-sse"/);
    } finally {
      abort.abort();
    }
  });

  it('lets only the configured site origin read the stream cross-origin', async () => {
    const corsHeader = async (origin: string) => {
      const abort = new AbortController();
      const res = await fetch(`${base}/events`, { headers: { origin }, signal: abort.signal });
      abort.abort();
      return res.headers.get('access-control-allow-origin');
    };
    expect(await corsHeader('https://site.example')).toBe('https://site.example');
    expect(await corsHeader('https://evil.example')).toBeNull();
    const other = await fetch(`${base}/health`, { headers: { origin: 'https://site.example' } });
    expect(other.headers.get('access-control-allow-origin')).toBeNull();
  });
});
