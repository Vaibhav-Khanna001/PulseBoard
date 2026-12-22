import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { ConfigService } from '@nestjs/config';
import { CheckerService } from './checker.service.js';
import type { CheckTarget } from './checker.service.js';

// A real local HTTP server, so the checker is tested against real network behaviour.
function startServer(): Promise<Server> {
  const server = createServer((req, res) => {
    switch (req.url) {
      case '/ok':
        res.writeHead(200).end('ok');
        break;
      case '/created':
        res.writeHead(201).end();
        break;
      case '/fail':
        res.writeHead(500).end('boom');
        break;
      case '/redirect':
        res.writeHead(302, { location: '/ok' }).end();
        break;
      case '/loop':
        res.writeHead(302, { location: '/loop' }).end();
        break;
      case '/to-ip':
        // From the "own origin" (localhost) to the same server by its IP address.
        res.writeHead(302, { location: `http://127.0.0.1:${(server.address() as AddressInfo).port}/ok` }).end();
        break;
      case '/slow':
        setTimeout(() => res.writeHead(200).end('late'), 1_000);
        break;
      default:
        res.writeHead(404).end();
    }
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

describe('CheckerService', () => {
  const checker = new CheckerService(new ConfigService({}));
  let server: Server;
  let base: string;

  const target = (path: string, overrides: Partial<CheckTarget> = {}): CheckTarget => ({
    url: `${base}${path}`,
    method: 'GET',
    timeoutMs: 2_000,
    expectedStatus: null,
    ...overrides,
  });

  beforeAll(async () => {
    server = await startServer();
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(() => {
    server.closeAllConnections();
    server.close();
  });

  it('reports a 200 as up, with a response time', async () => {
    const outcome = await checker.check(target('/ok'));
    expect(outcome).toMatchObject({ isUp: true, statusCode: 200, error: null });
    expect(outcome.responseTimeMs).toBeGreaterThanOrEqual(0);
  });

  it('works with HEAD requests', async () => {
    expect(await checker.check(target('/ok', { method: 'HEAD' }))).toMatchObject({
      isUp: true,
      statusCode: 200,
    });
  });

  it('reports a 500 as down with the status as the error', async () => {
    expect(await checker.check(target('/fail'))).toMatchObject({
      isUp: false,
      statusCode: 500,
      error: 'HTTP 500',
    });
  });

  it('follows redirects and judges the final response', async () => {
    expect(await checker.check(target('/redirect'))).toMatchObject({ isUp: true, statusCode: 200 });
  });

  it('honours an exact expected status', async () => {
    expect(await checker.check(target('/created', { expectedStatus: 201 }))).toMatchObject({
      isUp: true,
    });
    expect(await checker.check(target('/ok', { expectedStatus: 201 }))).toMatchObject({
      isUp: false,
      error: 'HTTP 200',
    });
  });

  it('times out slow endpoints', async () => {
    const outcome = await checker.check(target('/slow', { timeoutMs: 200 }));
    expect(outcome).toEqual({
      isUp: false,
      statusCode: null,
      responseTimeMs: null,
      error: 'Timeout after 200 ms',
    });
  });

  it('reports a refused connection by its error code', async () => {
    // Bind a port, then close it, so nothing is listening there.
    const closed = await startServer();
    const port = (closed.address() as AddressInfo).port;
    await new Promise((resolve) => closed.close(resolve));

    expect(await checker.check(target('', { url: `http://127.0.0.1:${port}/` }))).toMatchObject({
      isUp: false,
      statusCode: null,
      error: 'ECONNREFUSED',
    });
  });

  it('reports a refused connection on localhost, where IPv6 and IPv4 both fail', async () => {
    const closed = await startServer();
    const port = (closed.address() as AddressInfo).port;
    await new Promise((resolve) => closed.close(resolve));

    expect(await checker.check(target('', { url: `http://localhost:${port}/` }))).toMatchObject({
      isUp: false,
      error: 'ECONNREFUSED',
    });
  });

  it('explains failures that have no error code, such as a blocked port', async () => {
    // Port 9 is on the Fetch standard's blocked list, so fetch refuses before connecting.
    expect(await checker.check(target('', { url: 'http://127.0.0.1:9/' }))).toMatchObject({
      isUp: false,
      error: 'bad port',
    });
  });

  it('gives up after 5 redirects', async () => {
    expect(await checker.check(target('/loop'))).toMatchObject({
      isUp: false,
      error: 'More than 5 redirects',
    });
  });

  describe('with BLOCK_PRIVATE_URLS=true', () => {
    let guarded: CheckerService;

    beforeAll(() => {
      const port = String((server.address() as AddressInfo).port);
      guarded = new CheckerService(new ConfigService({ BLOCK_PRIVATE_URLS: 'true', PORT: port }));
    });

    it('refuses private addresses without connecting', async () => {
      expect(await guarded.check(target('/ok'))).toEqual({
        isUp: false,
        statusCode: null,
        responseTimeMs: null,
        error: 'Blocked: 127.0.0.1 is a private address',
      });
      const metadata = await guarded.check({ ...target(''), url: 'http://169.254.169.254/latest/' });
      expect(metadata.error).toBe('Blocked: 169.254.169.254 is a private address');
    });

    it("still reaches the API's own demo endpoints on localhost:PORT", async () => {
      const own = `http://localhost:${(server.address() as AddressInfo).port}`;
      expect(await guarded.check({ ...target(''), url: `${own}/ok` })).toMatchObject({ isUp: true });
    });

    it('refuses a redirect from an allowed URL to a private address', async () => {
      const own = `http://localhost:${(server.address() as AddressInfo).port}`;
      expect(await guarded.check({ ...target(''), url: `${own}/to-ip` })).toMatchObject({
        isUp: false,
        error: 'Blocked: 127.0.0.1 is a private address',
      });
    });
  });
});
