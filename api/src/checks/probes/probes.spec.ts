import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { Server } from 'node:http';
import { createServer as createTcpServer } from 'node:net';
import type { AddressInfo, Server as TcpServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer as createTlsServer } from 'node:tls';
import { ConfigService } from '@nestjs/config';
import { CheckerService, describeFetchError } from '../checker.service.js';
import { onAbort } from './probe.js';
import type { CheckTarget } from './probe.js';
import { DnsProbe } from './dns.probe.js';
import type { ResolveFn } from './dns.probe.js';
import { HEARTBEAT_GRACE_SECONDS, HeartbeatProbe } from './heartbeat.probe.js';
import { MAX_BODY_BYTES, valueAtPath } from './http.probe.js';
import { parseHostPort } from './tcp.probe.js';
import { certificateError } from './tls.probe.js';

const listen = <T extends Server | TcpServer>(server: T) =>
  new Promise<number>((resolve) =>
    server.listen(0, '127.0.0.1', () => resolve((server.address() as AddressInfo).port)),
  );

const base = { method: 'GET', timeoutMs: 2_000, expectedStatus: null } as const;
const checker = new CheckerService(new ConfigService({}));
const guarded = new CheckerService(new ConfigService({ BLOCK_PRIVATE_URLS: 'true' }));

describe('KEYWORD and JSON checks', () => {
  let server: Server;
  let url: string;
  beforeAll(async () => {
    server = createServer((req, res) => {
      if (req.url === '/status') {
        res.writeHead(200, { 'content-type': 'application/json' });
        return res.end(JSON.stringify({ status: { indicator: 'none' }, items: [{ ok: true }] }));
      }
      if (req.url === '/huge') {
        res.writeHead(200);
        res.write('x'.repeat(MAX_BODY_BYTES + 10));
        return res.end('needle'); // past the read limit
      }
      if (req.url === '/fail') return res.writeHead(500).end('Welcome');
      res.writeHead(200).end('<h1>Welcome to the shop</h1>');
    });
    url = `http://127.0.0.1:${await listen(server)}`;
  });
  afterAll(() => {
    server.closeAllConnections();
    server.close();
  });

  const keyword = (path: string, word: string): CheckTarget => ({
    ...base,
    type: 'KEYWORD',
    url: url + path,
    keyword: word,
  });
  const json = (jsonPath: string, jsonExpected: string): CheckTarget => ({
    ...base,
    type: 'JSON',
    url: `${url}/status`,
    jsonPath,
    jsonExpected,
  });

  it('is up when the body contains the keyword, down when it does not', async () => {
    expect(await checker.check(keyword('/', 'Welcome'))).toMatchObject({ isUp: true, error: null });
    expect(await checker.check(keyword('/', 'Sold out'))).toMatchObject({
      isUp: false,
      statusCode: 200,
      error: 'Keyword "Sold out" not found in the response',
    });
  });

  it('reports a failing status before looking at the body', async () => {
    expect(await checker.check(keyword('/fail', 'Welcome'))).toMatchObject({
      isUp: false,
      error: 'HTTP 500',
    });
  });

  it('reads at most 1 MB of the body', async () => {
    expect((await checker.check(keyword('/huge', 'needle'))).isUp).toBe(false);
  });

  it('compares the value at a JSON path as text', async () => {
    expect(await checker.check(json('status.indicator', 'none'))).toMatchObject({ isUp: true });
    expect(await checker.check(json('items.0.ok', 'true'))).toMatchObject({ isUp: true });
    expect(await checker.check(json('status.indicator', 'major'))).toMatchObject({
      isUp: false,
      error: 'status.indicator is "none", expected "major"',
    });
    expect(await checker.check(json('status.missing', 'x'))).toMatchObject({
      error: 'status.missing is missing from the response',
    });
    expect(await checker.check({ ...json('a', 'b'), url: `${url}/` })).toMatchObject({
      error: 'Response is not valid JSON',
    });
  });

  it('walks objects and arrays, and stops at missing keys', () => {
    const data = { a: { b: [{ c: 1 }] } };
    expect(valueAtPath(data, 'a.b.0.c')).toBe(1);
    expect(valueAtPath(data, 'a.x.c')).toBeUndefined();
    expect(valueAtPath('text', 'a')).toBeUndefined();
  });
});

describe('TCP checks', () => {
  let server: TcpServer;
  let port: number;
  beforeAll(async () => {
    server = createTcpServer((socket) => socket.end());
    port = await listen(server);
  });
  afterAll(() => server.close());

  const tcp = (url: string): CheckTarget => ({ ...base, type: 'TCP', url });

  it('is up when the port accepts a connection', async () => {
    const outcome = await checker.check(tcp(`127.0.0.1:${port}`));
    expect(outcome).toMatchObject({ isUp: true, statusCode: null, error: null });
    expect(outcome.responseTimeMs).toBeGreaterThanOrEqual(0);
  });

  it('reports a refused connection and a malformed target', async () => {
    expect(await checker.check(tcp('127.0.0.1:59999'))).toMatchObject({
      isUp: false,
      error: 'ECONNREFUSED',
    });
    expect(await checker.check(tcp('no-port-here'))).toMatchObject({
      error: 'Target must be host:port',
    });
  });

  it('refuses private addresses when guarded', async () => {
    expect(await guarded.check(tcp(`localhost:${port}`))).toMatchObject({
      isUp: false,
      error: 'Blocked: 127.0.0.1 is a private address',
    });
  });

  it('parses host:port, including bracketed IPv6', () => {
    expect(parseHostPort('1.1.1.1:53')).toEqual({ host: '1.1.1.1', port: 53 });
    expect(parseHostPort('[::1]:5432')).toEqual({ host: '[::1]', port: 5432 });
    expect(parseHostPort('db.example.com:70000')).toBeNull();
    expect(parseHostPort('https://example.com')).toBeNull();
  });
});

describe('DNS checks', () => {
  const answers: Record<string, string[]> = { 'example.com A': ['93.184.215.14'] };
  const fakeResolve: ResolveFn = (host, type) => {
    const found = answers[`${host} ${type}`];
    if (found) return Promise.resolve(found);
    return Promise.reject(Object.assign(new Error('no data'), { code: 'ENODATA' }));
  };
  answers['example.com MX'] = ['Mail.Example.com.'];
  const probe = new DnsProbe(fakeResolve);
  const dns = (over: Partial<CheckTarget>): CheckTarget => ({
    ...base,
    type: 'DNS',
    url: 'example.com',
    ...over,
  });
  const signal = new AbortController().signal;

  it('is up when the record exists', async () => {
    expect(await probe.run(dns({ dnsRecordType: 'A' }), signal)).toMatchObject({ isUp: true });
  });

  it('matches an expected answer regardless of case and trailing dot', async () => {
    expect(
      await probe.run(dns({ dnsRecordType: 'MX', dnsExpected: 'mail.example.com' }), signal),
    ).toMatchObject({ isUp: true });
    expect(
      await probe.run(dns({ dnsRecordType: 'A', dnsExpected: '10.0.0.1' }), signal),
    ).toMatchObject({ isUp: false, error: 'Expected 10.0.0.1, got 93.184.215.14' });
  });

  it('reports a missing record', async () => {
    expect(await probe.run(dns({ dnsRecordType: 'AAAA' }), signal)).toMatchObject({
      isUp: false,
      error: 'No AAAA record (ENODATA)',
    });
  });
});

describe('TLS certificates', () => {
  const now = new Date('2027-01-01T00:00:00Z');
  const inDays = (d: number) => new Date(now.getTime() + d * 86_400_000);
  const ok = { authorized: true, authorizationError: null };

  it('passes a trusted certificate with enough days left', () => {
    expect(certificateError({ ...ok, validTo: inDays(60) }, 14, now)).toBeNull();
  });

  it('fails when the certificate expires within the minimum', () => {
    expect(certificateError({ ...ok, validTo: inDays(9.5) }, 14, now)).toBe(
      'Certificate expires in 9 days (under 14)',
    );
    expect(certificateError({ ...ok, validTo: inDays(1.2) }, 14, now)).toBe(
      'Certificate expires in 1 day (under 14)',
    );
  });

  it('fails expired and untrusted certificates', () => {
    expect(certificateError({ ...ok, validTo: inDays(-3) }, 14, now)).toBe(
      'Certificate expired on 2026-12-29',
    );
    expect(
      certificateError(
        {
          authorized: false,
          authorizationError: 'DEPTH_ZERO_SELF_SIGNED_CERT',
          validTo: inDays(90),
        },
        14,
        now,
      ),
    ).toBe('Certificate not trusted (DEPTH_ZERO_SELF_SIGNED_CERT)');
  });

  // A real handshake needs a certificate; openssl makes one (present on macOS and CI runners).
  const hasOpenssl = (() => {
    try {
      execFileSync('openssl', ['version']);
      return true;
    } catch {
      return false;
    }
  })();

  it.runIf(hasOpenssl)('reports a self-signed server as untrusted, with its expiry', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pb-tls-'));
    execFileSync(
      'openssl',
      [
        'req',
        '-x509',
        '-newkey',
        'rsa:2048',
        '-nodes',
        '-days',
        '30',
        '-subj',
        '/CN=localhost',
        '-keyout',
        join(dir, 'key.pem'),
        '-out',
        join(dir, 'cert.pem'),
      ],
      { stdio: 'ignore' },
    );
    const server = createTlsServer({
      key: readFileSync(join(dir, 'key.pem')),
      cert: readFileSync(join(dir, 'cert.pem')),
    });
    const port = await listen(server);
    try {
      const outcome = await checker.check({
        ...base,
        type: 'TLS',
        url: `https://localhost:${port}`,
      });
      expect(outcome).toMatchObject({
        isUp: false,
        error: 'Certificate not trusted (DEPTH_ZERO_SELF_SIGNED_CERT)',
      });
      const days = ((outcome.certExpiresAt?.getTime() ?? 0) - Date.now()) / 86_400_000;
      expect(days).toBeGreaterThan(29);
      expect(days).toBeLessThan(31);
    } finally {
      server.close();
    }
  });

  it('refuses private addresses when guarded, before connecting', async () => {
    expect(
      await guarded.check({ ...base, type: 'TLS', url: 'https://localhost:59999' }),
    ).toMatchObject({ isUp: false, error: 'Blocked: 127.0.0.1 is a private address' });
  });
});

describe('Heartbeat checks', () => {
  const now = new Date('2027-01-01T12:00:00Z');
  const probe = new HeartbeatProbe(() => now);
  const beat = (secondsAgo: number | null): CheckTarget => ({
    ...base,
    type: 'HEARTBEAT',
    url: '',
    intervalSeconds: 60,
    lastHeartbeatAt: secondsAgo === null ? null : new Date(now.getTime() - secondsAgo * 1000),
  });

  it('is up while pings arrive within the interval plus grace', async () => {
    expect(await probe.run(beat(5))).toMatchObject({ isUp: true });
    expect(await probe.run(beat(60 + HEARTBEAT_GRACE_SECONDS))).toMatchObject({ isUp: true });
  });

  it('is down when the job is late or never pinged', async () => {
    expect(await probe.run(beat(200))).toMatchObject({
      isUp: false,
      error: 'No heartbeat for 200 s (expected every 60 s)',
    });
    expect(await probe.run(beat(null))).toMatchObject({ error: 'No heartbeat received yet' });
  });
});

describe('Deadlines', () => {
  it('aborts socket work when the deadline passes, reported as a timeout', async () => {
    let cleaned = false;
    const err: unknown = await onAbort(AbortSignal.timeout(5), () => (cleaned = true)).catch(
      (e: unknown) => e,
    );
    expect(cleaned).toBe(true);
    expect(describeFetchError(err, 5)).toBe('Timeout after 5 ms');
  });
});
