// HTTP end-to-end tests: the whole app (AppModule + configureApp, exactly as
// main.ts boots it) against the real PostgreSQL test database, called over HTTP.
// A local server stands in for a monitored endpoint, so checks are deterministic.
import { createServer } from 'node:http';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource, Like } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { Incident } from '../src/incidents/incident.entity.js';
import { Monitor } from '../src/monitors/monitor.entity.js';
import { NotificationChannel } from '../src/channels/notification-channel.entity.js';

const PREFIX = 'api-e2e-';
const MISSING_ID = '00000000-0000-4000-8000-000000000000';

interface MonitorBody {
  id: string;
  name: string;
  status: string;
  isActive: boolean;
  method: string;
  intervalSeconds: number;
  consecutiveFailures: number;
}

describe('REST API (HTTP end to end)', () => {
  let app: INestApplication<App>;
  let http: App;
  let target: Server;
  let targetUrl: string;

  beforeAll(async () => {
    target = createServer((_req, res) => res.writeHead(200).end('ok'));
    await new Promise<void>((resolve) => target.listen(0, '127.0.0.1', resolve));
    targetUrl = `http://127.0.0.1:${(target.address() as AddressInfo).port}/`;
    process.env.ADMIN_PASSWORD = ''; // auth off, whatever a local .env says (auth.e2e-spec covers it)

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    http = app.getHttpServer();
  });

  afterAll(async () => {
    await app.get(DataSource).getRepository(Monitor).delete({ name: Like(`${PREFIX}%`) });
    const channels = app.get(DataSource).getRepository(NotificationChannel);
    await channels.delete({ name: Like(`${PREFIX}%`) });
    await app.close();
    target.closeAllConnections();
    target.close();
  });

  const createMonitor = async (body: Record<string, unknown> = {}): Promise<MonitorBody> => {
    const res = await request(http)
      .post('/api/monitors')
      .send({ name: `${PREFIX}${Date.now()}`, url: targetUrl, ...body })
      .expect(201);
    return res.body as MonitorBody;
  };

  it('posts and deletes updates on an incident timeline, oldest first', async () => {
    const monitor = await createMonitor();
    const incident = await app.get(DataSource).getRepository(Incident).save({
      monitorId: monitor.id,
      startedAt: new Date(),
      cause: 'HTTP 500',
    });
    const post = (body: Record<string, unknown>) =>
      request(http).post(`/api/incidents/${incident.id}/updates`).send(body);

    const first = await post({ status: 'INVESTIGATING', message: '  Looking into errors.  ' });
    expect(first.status).toBe(201);
    expect(first.body).toMatchObject({ status: 'INVESTIGATING', message: 'Looking into errors.' });
    await post({ status: 'IDENTIFIED', message: 'A bad deploy; rolling back.' }).expect(201);
    await post({ status: 'FIXED', message: 'x' }).expect(400);
    await post({ status: 'MONITORING', message: '   ' }).expect(400);
    await post({ status: 'MONITORING', message: 'x'.repeat(2001) }).expect(400);
    await request(http)
      .post(`/api/incidents/${MISSING_ID}/updates`)
      .send({ status: 'MONITORING', message: 'x' })
      .expect(404);

    const list = await request(http).get(`/api/monitors/${monitor.id}/incidents`).expect(200);
    const updates = (list.body as { updates: { status: string; id: string }[] }[])[0].updates;
    expect(updates.map((u) => u.status)).toEqual(['INVESTIGATING', 'IDENTIFIED']);

    await request(http)
      .delete(`/api/incidents/${incident.id}/updates/${updates[0].id}`)
      .expect(204);
    await request(http)
      .delete(`/api/incidents/${incident.id}/updates/${updates[0].id}`)
      .expect(404);
  });

  it('schedules, lists and cancels a maintenance window over HTTP', async () => {
    const monitor = await createMonitor();
    const soon = (m: number) => new Date(Date.now() + m * 60_000).toISOString();
    const post = (body: Record<string, unknown>) =>
      request(http).post('/api/maintenance').send(body);

    await post({ title: 'x', startsAt: soon(1), endsAt: soon(2), monitorIds: [] }).expect(400);
    const bad = { title: 'x', startsAt: 'tomorrow', endsAt: soon(2), monitorIds: [monitor.id] };
    await post(bad).expect(400);
    const created = await post({
      title: 'Upgrade',
      startsAt: soon(-1),
      endsAt: soon(30),
      monitorIds: [monitor.id],
    }).expect(201);
    expect(created.body).toMatchObject({ title: 'Upgrade', monitors: [{ id: monitor.id }] });

    const shown = await request(http).get(`/api/monitors/${monitor.id}`).expect(200);
    expect(shown.body).toMatchObject({ status: 'MAINTENANCE' });
    const list = await request(http).get('/api/maintenance').expect(200);
    expect((list.body as { id: string }[]).map((w) => w.id)).toContain(created.body.id);

    await request(http).delete(`/api/maintenance/${created.body.id}`).expect(204);
    await request(http).delete(`/api/maintenance/${created.body.id}`).expect(404);
    const after = await request(http).get(`/api/monitors/${monitor.id}`).expect(200);
    expect(after.body).toMatchObject({ status: 'PENDING' });
  });

  it('reports health, including the database', async () => {
    const res = await request(http).get('/api/health').expect(200);
    expect(res.body).toEqual({ status: 'ok', db: 'up' });
  });

  it('gives every response a request ID, keeping a safe incoming one', async () => {
    const fresh = await request(http).get('/api/health').expect(200);
    expect(fresh.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);

    const kept = await request(http).get('/api/health').set('x-request-id', 'lb-abc.123');
    expect(kept.headers['x-request-id']).toBe('lb-abc.123');

    const unsafe = await request(http)
      .get('/api/health')
      .set('x-request-id', 'bad id\twith spaces');
    expect(unsafe.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('serves routes only under /api', async () => {
    await request(http).get('/').expect(404);
    await request(http).get('/monitors').expect(404);
  });

  it('creates a monitor with sensible defaults', async () => {
    const m = await createMonitor();
    expect(m).toMatchObject({
      status: 'PENDING',
      isActive: true,
      method: 'GET',
      intervalSeconds: 60,
      consecutiveFailures: 0,
    });
    await request(http).get(`/api/monitors/${m.id}`).expect(200);
  });

  it.each([
    ['an invalid URL', { url: 'not a url' }, 'url must be a URL address'],
    ['a non-HTTP URL', { url: 'ftp://example.com' }, 'url must be a URL address'],
    ['an interval below 10 s', { intervalSeconds: 5 }, 'intervalSeconds must not be less than 10'],
    ['a string interval', { intervalSeconds: '30' }, 'intervalSeconds must be an integer number'],
    ['an unknown field', { foo: 1 }, 'property foo should not exist'],
  ])('rejects %s with a readable 400', async (_label, override, message) => {
    const res = await request(http)
      .post('/api/monitors')
      .send({ name: `${PREFIX}invalid`, url: targetUrl, ...override })
      .expect(400);
    expect(res.body.message).toContain(message);
  });

  it.each([
    ['TCP', { type: 'TCP', url: '1.1.1.1:53' }],
    ['DNS', { type: 'DNS', url: 'example.com', dnsRecordType: 'MX' }],
    ['TLS', { type: 'TLS', url: 'https://example.com' }],
    ['KEYWORD', { type: 'KEYWORD', keyword: 'ok' }],
    ['JSON', { type: 'JSON', jsonPath: 'status', jsonExpected: 'ok' }],
  ])('creates a %s monitor', async (_label, body) => {
    const m = await createMonitor(body);
    expect(m).toMatchObject(body);
  });

  it.each([
    ['TCP without a port', { type: 'TCP', url: 'example.com' }, 'url must be host:port'],
    ['KEYWORD without a keyword', { type: 'KEYWORD' }, 'keyword is required'],
    ['an unknown type', { type: 'PING' }, 'type must be one of'],
  ])('rejects %s', async (_label, body, message) => {
    const res = await request(http)
      .post('/api/monitors')
      .send({ name: `${PREFIX}bad`, url: targetUrl, ...body })
      .expect(400);
    expect((res.body as { message: string[] }).message.join(' ')).toContain(message);
  });

  it('validates an update against the saved type, changing only what was sent', async () => {
    const m = await createMonitor({ type: 'TCP', url: '1.1.1.1:53' });
    const renamed = await request(http)
      .patch(`/api/monitors/${m.id}`)
      .send({ name: `${PREFIX}renamed` })
      .expect(200);
    expect(renamed.body).toMatchObject({ type: 'TCP', url: '1.1.1.1:53' });
    await request(http)
      .patch(`/api/monitors/${m.id}`)
      .send({ url: 'https://example.com' })
      .expect(400);
  });

  it('records heartbeat pings, and never shows the token publicly', async () => {
    const m = await createMonitor({ type: 'HEARTBEAT' });
    expect(m).toMatchObject({ type: 'HEARTBEAT', url: '' });
    const hb = await request(http).get(`/api/monitors/${m.id}/heartbeat`).expect(200);
    const { token, path } = hb.body as { token: string; path: string };
    expect(path).toBe(`/api/heartbeat/${token}`);

    for (const res of [
      await request(http).get(`/api/monitors/${m.id}`),
      await request(http).get('/api/monitors'),
      await request(http).get('/api/status'),
    ]) {
      expect(JSON.stringify(res.body)).not.toContain(token);
    }

    await request(http).get(path).expect(200);
    await request(http).post(path).expect(200);
    const after = await request(http).get(`/api/monitors/${m.id}`).expect(200);
    expect((after.body as { lastHeartbeatAt: string | null }).lastHeartbeatAt).not.toBeNull();

    await request(http).get('/api/heartbeat/unknown-token-123456789012').expect(404);
    await request(http).get('/api/heartbeat/x').expect(404);
    const http2 = await createMonitor();
    await request(http).get(`/api/monitors/${http2.id}/heartbeat`).expect(404);
  });

  it('returns 400 for a malformed id and 404 for an unknown one', async () => {
    await request(http).get('/api/monitors/abc').expect(400);
    const res = await request(http).get(`/api/monitors/${MISSING_ID}`).expect(404);
    expect(res.body.message).toBe('Monitor not found');
  });

  it('pauses and resumes a monitor', async () => {
    const m = await createMonitor();
    const paused = await request(http)
      .patch(`/api/monitors/${m.id}`)
      .send({ isActive: false })
      .expect(200);
    expect(paused.body).toMatchObject({ isActive: false, status: 'PAUSED' });

    const resumed = await request(http)
      .patch(`/api/monitors/${m.id}`)
      .send({ isActive: true })
      .expect(200);
    expect(resumed.body).toMatchObject({ isActive: true, status: 'PENDING', consecutiveFailures: 0 });
  });

  it('runs a check on demand and feeds the list, stats and checks', async () => {
    const m = await createMonitor();
    const check = await request(http).post(`/api/monitors/${m.id}/check`).expect(201);
    expect(check.body).toMatchObject({ monitorId: m.id, isUp: true, statusCode: 200, error: null });

    const monitor = await request(http).get(`/api/monitors/${m.id}`).expect(200);
    expect(monitor.body.status).toBe('UP');

    const list = await request(http).get('/api/monitors').expect(200);
    const item = (list.body as { id: string; uptime24h: number; recent: boolean[] }[]).find(
      (x) => x.id === m.id,
    );
    expect(item).toMatchObject({ uptime24h: 100, recent: [true] });

    const stats = await request(http).get(`/api/monitors/${m.id}/stats`).expect(200);
    expect(stats.body).toMatchObject({ range: '24h', totalChecks: 1, uptimePct: 100 });

    const checks = await request(http).get(`/api/monitors/${m.id}/checks?limit=5`).expect(200);
    expect(checks.body).toHaveLength(1);
  });

  it('validates query parameters', async () => {
    const m = await createMonitor();
    await request(http).get(`/api/monitors/${m.id}/stats?range=2d`).expect(400);
    await request(http).get(`/api/monitors/${m.id}/checks?limit=500`).expect(400);
    await request(http).get(`/api/monitors/${MISSING_ID}/stats`).expect(404);
  });

  it('shows only public monitors on the status page, never their URLs', async () => {
    const pub = await createMonitor({ name: `${PREFIX}public` });
    const hidden = await createMonitor({ name: `${PREFIX}private`, isPublic: false });

    const res = await request(http).get('/api/status').expect(200);
    const ids = (res.body.monitors as { id: string }[]).map((x) => x.id);
    expect(ids).toContain(pub.id);
    expect(ids).not.toContain(hidden.id);
    expect(JSON.stringify(res.body)).not.toContain(targetUrl);
    expect(['OPERATIONAL', 'PARTIAL_OUTAGE', 'MAJOR_OUTAGE']).toContain(res.body.overall);
  });

  it('stores a channel but never returns its secret URL, and links it to monitors', async () => {
    const secret = 'https://hooks.slack.com/services/T000/B000/secret-token';
    const created = await request(http)
      .post('/api/channels')
      .send({ name: `${PREFIX}Ops Slack`, type: 'slack', target: secret })
      .expect(201);
    const channel = created.body as { id: string };
    expect(created.body).toMatchObject({
      type: 'slack',
      targetHint: 'hooks.slack.com',
      events: ['incident', 'degraded', 'slo'],
      monitorCount: 0,
      signingSecret: null, // only plain webhooks are signed
    });

    const m = await createMonitor({ channelIds: [channel.id] });
    expect(m).toMatchObject({ channels: [{ id: channel.id, name: `${PREFIX}Ops Slack` }] });

    // Not in any read: the channel list, one monitor, the monitor list, or the status page.
    const reads = await Promise.all([
      request(http).get('/api/channels').expect(200),
      request(http).get(`/api/monitors/${m.id}`).expect(200),
      request(http).get('/api/monitors').expect(200),
      request(http).get('/api/status').expect(200),
    ]);
    for (const res of reads) expect(JSON.stringify(res.body)).not.toContain('secret-token');
    const listed = (reads[0].body as { id: string; monitorCount: number }[]).find(
      (c) => c.id === channel.id,
    );
    expect(listed).toMatchObject({ monitorCount: 1 });

    // Other edits keep the link; [] removes it; unknown ids are refused.
    const renamed = await request(http)
      .patch(`/api/monitors/${m.id}`)
      .send({ name: `${PREFIX}renamed` })
      .expect(200);
    expect(renamed.body.channels).toHaveLength(1);
    const cleared = await request(http)
      .patch(`/api/monitors/${m.id}`)
      .send({ channelIds: [] })
      .expect(200);
    expect(cleared.body.channels).toEqual([]);
    const unknown = await request(http)
      .patch(`/api/monitors/${m.id}`)
      .send({ channelIds: [MISSING_ID] })
      .expect(400);
    expect(unknown.body.message).toBe('channelIds contains an unknown channel');

    // Deleting a channel unlinks it.
    const relink = { channelIds: [channel.id] };
    await request(http).patch(`/api/monitors/${m.id}`).send(relink).expect(200);
    await request(http).delete(`/api/channels/${channel.id}`).expect(204);
    const after = await request(http).get(`/api/monitors/${m.id}`).expect(200);
    expect(after.body.channels).toEqual([]);
    await request(http).delete(`/api/channels/${channel.id}`).expect(404);
  });

  it('validates channels', async () => {
    const bad = async (body: Record<string, unknown>) =>
      (await request(http).post('/api/channels').send(body).expect(400)).body.message as unknown;
    const ok = { name: `${PREFIX}c`, type: 'webhook', target: 'https://hook.example/x' };
    expect(await bad({ ...ok, type: 'pager' })).toContain(
      'type must be one of the following values: slack, discord, teams, webhook, email',
    );
    expect(await bad({ ...ok, target: 'not a url' })).toEqual(['target must be an http(s) URL']);
    expect(await bad({ ...ok, type: 'slack' })).toEqual([
      'A slack channel needs a https://hooks.slack.com/… URL',
    ]);
    expect(await bad({ ...ok, events: ['pages'] })).toContain(
      'each value in events must be one of the following values: incident, degraded, slo',
    );
    expect(await bad({ ...ok, events: [] })).toContain('events must contain at least 1 elements');
    // This test server has no RESEND_API_KEY.
    expect(await bad({ ...ok, type: 'email', target: 'oncall@example.com' })).toEqual([
      'Email channels need RESEND_API_KEY set on the server',
    ]);
    expect(await bad({ ...ok, type: 'email', target: 'oncall' })).toContain(
      'target must be an email address',
    );
  });

  it('gives a plain webhook channel a signing secret, once', async () => {
    const res = await request(http)
      .post('/api/channels')
      .send({ name: `${PREFIX}hook`, type: 'webhook', target: targetUrl, events: ['incident'] })
      .expect(201);
    expect(res.body.signingSecret).toMatch(/^whsec_[0-9a-f]{64}$/);
    const list = await request(http).get('/api/channels').expect(200);
    expect(JSON.stringify(list.body)).not.toContain(res.body.signingSecret as string);
  });

  it('sends a test alert to a channel and reports the delivery', async () => {
    // The local target server answers 200 to any request, so it can act as the webhook.
    const created = await request(http)
      .post('/api/channels')
      .send({ name: `${PREFIX}test hook`, type: 'webhook', target: targetUrl })
      .expect(201);
    const res = await request(http).post(`/api/channels/${created.body.id}/test`).expect(200);
    expect(res.body).toEqual({
      delivered: true,
      channel: 'webhook',
      statusCode: 200,
      error: null,
      attempts: 1,
    });
    await request(http).post(`/api/channels/${MISSING_ID}/test`).expect(404);
  });

  it('serves embeddable SVG badges for public, active monitors only', async () => {
    // supertest buffers only text types as a string; collect the SVG ourselves.
    const svg = (path: string, status = 200) =>
      request(http)
        .get(path)
        .parse((res, done) => {
          let body = '';
          res.on('data', (chunk: Buffer) => (body += chunk.toString()));
          res.on('end', () => done(null, body));
        })
        .expect(status);
    const monitor = await createMonitor({ name: `${PREFIX}badge <b>` });
    await request(http).post(`/api/monitors/${monitor.id}/check`).expect(201);

    const status = await svg(`/api/badges/${monitor.id}/status.svg`);
    expect(status.headers['content-type']).toBe('image/svg+xml; charset=utf-8');
    expect(status.headers['cache-control']).toBe('public, max-age=60');
    expect(status.headers['cross-origin-resource-policy']).toBe('cross-origin');
    expect(status.body).toContain(`aria-label="${PREFIX}badge &lt;b&gt;: up"`);
    expect((await svg(`/api/badges/${monitor.id}/uptime.svg?range=24h`)).body).toContain(
      'uptime 24h: 100%',
    );
    await svg(`/api/badges/${monitor.id}/uptime.svg?range=1y`, 400);

    const hidden = await createMonitor({ isPublic: false });
    await svg(`/api/badges/${hidden.id}/status.svg`, 404);
    await request(http).patch(`/api/monitors/${monitor.id}`).send({ isActive: false }).expect(200);
    await svg(`/api/badges/${monitor.id}/status.svg`, 404);
  });

  it('deletes a monitor with its history', async () => {
    const m = await createMonitor();
    await request(http).post(`/api/monitors/${m.id}/check`).expect(201);
    await request(http).delete(`/api/monitors/${m.id}`).expect(204);
    await request(http).get(`/api/monitors/${m.id}`).expect(404);
    const [{ count }] = (await app
      .get(DataSource)
      .query('SELECT count(*)::int AS count FROM check_results WHERE monitor_id = $1', [m.id])) as {
      count: number;
    }[];
    expect(count).toBe(0);
  });

  it('exposes Prometheus metrics without monitor names or URLs', async () => {
    const m = await createMonitor();
    await request(http).post(`/api/monitors/${m.id}/check`).expect(201);
    await request(http).get(`/api/monitors/${m.id}`).expect(200);

    const res = await request(http).get('/api/metrics').expect(200);
    expect(res.headers['content-type']).toContain('text/plain');
    expect(res.text).toMatch(/^pulseboard_checks_total\{result="up"\} [1-9]/m);
    expect(res.text).toMatch(/^pulseboard_check_duration_seconds_count [1-9]/m);
    expect(res.text).toMatch(/^pulseboard_monitors\{status="UP"\} [1-9]/m);
    expect(res.text).toContain('pulseboard_scheduler_backlog_seconds');
    expect(res.text).toMatch(/^pulseboard_alert_outbox_pending\{measure="count"\} \d+/m);
    expect(res.text).toContain('route="/api/monitors/:id",status="2xx"');
    expect(res.text).toContain('process_cpu_user_seconds_total');
    expect(res.text).not.toContain(PREFIX);
    expect(res.text).not.toContain(targetUrl);
  });

  it('publishes the OpenAPI document', async () => {
    const res = await request(http).get('/api/docs-json').expect(200);
    expect(Object.keys(res.body.paths)).toEqual(
      expect.arrayContaining(['/api/monitors', '/api/monitors/{id}/stats', '/api/status']),
    );
  });
});
