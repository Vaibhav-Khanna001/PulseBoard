import { createServer } from 'node:http';
import type { IncomingMessage, Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { ConfigService } from '@nestjs/config';
import type { AlertEvent } from './alert-message.js';
import { AlertsService } from './alerts.service.js';

interface Received {
  path: string;
  contentType: string | undefined;
  authorization: string | undefined;
  body: unknown;
}

const event: AlertEvent = {
  type: 'incident.opened',
  monitor: { id: 'm1', name: 'Payments API', url: 'https://pay.example.com' },
  cause: 'HTTP 500',
  startedAt: new Date('2026-01-01T10:00:00Z'),
  resolvedAt: null,
  link: null,
};

/** A plain webhook channel at this URL. */
const hook = (target: string) => ({ type: 'webhook' as const, target });

const readBody = (req: IncomingMessage) =>
  new Promise<string>((resolve) => {
    let data = '';
    req.on('data', (chunk: Buffer) => (data += chunk.toString()));
    req.on('end', () => resolve(data));
  });

describe('AlertsService', () => {
  let server: Server;
  let base: string;
  let received: Received[];
  /** Status codes the fake webhook answers with, one per request; then 200. */
  let answers: number[];

  const makeService = (env: Record<string, string> = {}) => {
    const config = {
      get: (key: string) => env[key],
    } as unknown as ConfigService;
    const service = new AlertsService(config);
    service.retryDelaysMs = [10, 10];
    service.timeoutMs = 300;
    return service;
  };

  beforeAll(async () => {
    server = createServer((req, res) => {
      void readBody(req).then((raw) => {
        received.push({
          path: req.url ?? '',
          contentType: req.headers['content-type'],
          authorization: req.headers.authorization,
          body: JSON.parse(raw) as unknown,
        });
        if (req.url === '/slow') return; // never answers: the client times out
        if (req.url === '/redirect') {
          res.writeHead(302, { location: '/ok' }).end();
          return;
        }
        res.writeHead(answers.shift() ?? 200).end();
      });
    });
    await new Promise<void>((resolve) =>
      server.listen(0, '127.0.0.1', resolve),
    );
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  beforeEach(() => {
    received = [];
    answers = [];
  });

  afterAll(() => {
    server.closeAllConnections();
    server.close();
  });

  it('POSTs the alert as JSON', async () => {
    const result = await makeService().deliver(hook(`${base}/hook`), event);

    expect(result).toEqual({
      delivered: true,
      channel: 'webhook',
      statusCode: 200,
      error: null,
      attempts: 1,
    });
    expect(received).toHaveLength(1);
    expect(received[0].contentType).toBe('application/json');
    expect(received[0].body).toMatchObject({
      event: 'incident.opened',
      text: '🔴 Payments API is down: HTTP 500',
    });
  });

  describe('email through Resend', () => {
    const email = { type: 'email' as const, target: 'oncall@example.com' };
    const resend = () => ({ RESEND_API_KEY: 're_test', RESEND_API_URL: `${base}/emails` });

    it('POSTs the message to the Resend API with the key', async () => {
      const result = await makeService(resend()).deliver(email, event);
      expect(result).toMatchObject({ delivered: true, channel: 'email', attempts: 1 });
      expect(received[0]).toMatchObject({ path: '/emails', authorization: 'Bearer re_test' });
      expect(received[0].body).toMatchObject({
        from: 'PulseBoard <onboarding@resend.dev>',
        to: ['oncall@example.com'],
        subject: '🔴 Payments API is down: HTTP 500',
        text: expect.stringContaining('Cause: HTTP 500') as unknown,
      });
    });

    it('uses ALERT_EMAIL_FROM as the sender', async () => {
      await makeService({ ...resend(), ALERT_EMAIL_FROM: 'Ops <ops@example.com>' }).deliver(
        email,
        event,
      );
      expect(received[0].body).toMatchObject({ from: 'Ops <ops@example.com>' });
    });

    it('fails without a key, and does not retry a refused message', async () => {
      expect(await makeService().deliver(email, event)).toMatchObject({
        delivered: false,
        error: 'RESEND_API_KEY is not set',
        attempts: 1,
      });
      answers = [422];
      expect(await makeService(resend()).deliver(email, event)).toMatchObject({
        delivered: false,
        statusCode: 422,
        attempts: 1,
      });
    });
  });

  it('retries a 5xx and succeeds on a later attempt', async () => {
    answers = [503, 500];
    const result = await makeService().deliver(hook(`${base}/hook`), event);

    expect(result).toMatchObject({
      delivered: true,
      statusCode: 200,
      attempts: 3,
    });
    expect(received).toHaveLength(3);
  });

  it('retries 429 Too Many Requests', async () => {
    answers = [429];
    const result = await makeService().deliver(hook(`${base}/hook`), event);
    expect(result).toMatchObject({ delivered: true, attempts: 2 });
  });

  it('gives up after three attempts', async () => {
    answers = [500, 500, 500, 500];
    const result = await makeService().deliver(hook(`${base}/hook`), event);

    expect(result).toMatchObject({
      delivered: false,
      statusCode: 500,
      error: 'HTTP 500',
      attempts: 3,
    });
    expect(received).toHaveLength(3);
  });

  it('does not retry a 404 (the webhook was deleted)', async () => {
    answers = [404];
    const result = await makeService().deliver(hook(`${base}/hook`), event);

    expect(result).toMatchObject({
      delivered: false,
      statusCode: 404,
      error: 'HTTP 404',
      attempts: 1,
    });
    expect(received).toHaveLength(1);
  });

  it('does not follow redirects', async () => {
    const result = await makeService().deliver(hook(`${base}/redirect`), event);

    expect(result).toMatchObject({
      delivered: false,
      statusCode: 302,
      attempts: 1,
    });
    expect(received.map((r) => r.path)).toEqual(['/redirect']);
  });

  it('retries network errors and reports the cause', async () => {
    const result = await makeService().deliver(hook('http://127.0.0.1:59999/hook'), event);
    expect(result).toMatchObject({
      delivered: false,
      statusCode: null,
      error: 'ECONNREFUSED',
      attempts: 3,
    });
  });

  it('times out a webhook that never answers', async () => {
    const service = makeService();
    service.retryDelaysMs = []; // one attempt keeps the test fast
    const result = await service.deliver(hook(`${base}/slow`), event);
    expect(result).toMatchObject({
      delivered: false,
      error: 'Timeout after 300 ms',
      attempts: 1,
    });
  });

  it('refuses a webhook on a private address with BLOCK_PRIVATE_URLS=true, without retrying', async () => {
    const service = makeService({ BLOCK_PRIVATE_URLS: 'true' });
    expect(await service.deliver(hook(`${base}/hook`), event)).toEqual({
      delivered: false,
      channel: 'webhook',
      statusCode: null,
      error: 'Blocked: 127.0.0.1 is a private address',
      attempts: 1,
    });
    expect(received).toHaveLength(0);
  });

  it('builds a link to the monitor from PUBLIC_URL', () => {
    expect(makeService().linkFor('m1')).toBeNull();
    expect(
      makeService({ PUBLIC_URL: 'https://status.example.com/' }).linkFor('m1'),
    ).toBe('https://status.example.com/monitors/m1');
  });
});
