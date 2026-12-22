import { applyTypeDefaults, monitorConfigErrors } from './monitor-config.js';
import type { MonitorConfig } from './monitor-config.js';
import { Monitor } from './monitor.entity.js';

const config = (over: Partial<MonitorConfig>): MonitorConfig => ({
  type: 'HTTP',
  url: 'https://example.com',
  keyword: null,
  jsonPath: null,
  jsonExpected: null,
  dnsRecordType: null,
  tlsMinDays: null,
  timeoutMs: 5000,
  degradedThresholdMs: null,
  ...over,
});

describe('monitorConfigErrors', () => {
  it('requires the degraded threshold to be below the timeout', () => {
    expect(monitorConfigErrors(config({ degradedThresholdMs: 1000 }))).toEqual([]);
    expect(monitorConfigErrors(config({ degradedThresholdMs: 5000 }))).toEqual([
      'degradedThresholdMs must be below timeoutMs',
    ]);
    // Before saving, an unset timeout means the 5 s default.
    expect(
      monitorConfigErrors(config({ timeoutMs: undefined, degradedThresholdMs: 6000 })),
    ).toEqual(['degradedThresholdMs must be below timeoutMs']);
  });

  it('accepts http(s) URLs for HTTP, including localhost (the demo monitors)', () => {
    expect(monitorConfigErrors(config({}))).toEqual([]);
    expect(monitorConfigErrors(config({ url: 'http://localhost:3000/api/health' }))).toEqual([]);
  });

  it.each(['not a url', 'ftp://example.com', 'example.com', ''])('rejects the URL "%s"', (url) => {
    expect(monitorConfigErrors(config({ url }))).toEqual(['url must be a URL address']);
  });

  it('needs a keyword for KEYWORD and a path and value for JSON', () => {
    expect(monitorConfigErrors(config({ type: 'KEYWORD', keyword: '  ' }))).toEqual([
      'keyword is required for KEYWORD monitors',
    ]);
    expect(monitorConfigErrors(config({ type: 'JSON', jsonPath: 'a..b' }))).toEqual([
      'jsonPath must be a dotted path such as status.indicator',
      'jsonExpected is required for JSON monitors',
    ]);
    expect(
      monitorConfigErrors(config({ type: 'JSON', jsonPath: 'status.indicator', jsonExpected: '' })),
    ).toEqual([]);
  });

  it('takes host:port for TCP, a hostname for DNS and an https URL for TLS', () => {
    expect(monitorConfigErrors(config({ type: 'TCP', url: '1.1.1.1:53' }))).toEqual([]);
    expect(monitorConfigErrors(config({ type: 'TCP', url: 'https://example.com' }))).toEqual([
      'url must be host:port for TCP monitors, e.g. db.example.com:5432',
    ]);
    expect(monitorConfigErrors(config({ type: 'DNS', url: 'mail.example.com' }))).toEqual([]);
    expect(monitorConfigErrors(config({ type: 'DNS', url: 'https://example.com' }))).toEqual([
      'url must be a hostname for DNS monitors, e.g. example.com',
    ]);
    expect(monitorConfigErrors(config({ type: 'TLS', url: 'https://example.com:8443' }))).toEqual(
      [],
    );
    expect(monitorConfigErrors(config({ type: 'TLS', url: 'http://example.com' }))).toEqual([
      'url must be an https URL for TLS monitors',
    ]);
  });

  it('needs no target for HEARTBEAT', () => {
    expect(monitorConfigErrors(config({ type: 'HEARTBEAT', url: '' }))).toEqual([]);
  });
});

describe('applyTypeDefaults', () => {
  it('fills the defaults each type needs', () => {
    const dns = Object.assign(new Monitor(), { type: 'DNS', url: 'example.com' });
    applyTypeDefaults(dns);
    expect(dns.dnsRecordType).toBe('A');

    const tls = Object.assign(new Monitor(), { type: 'TLS', url: 'https://example.com' });
    applyTypeDefaults(tls);
    expect(tls.tlsMinDays).toBe(14);

    const beat = Object.assign(new Monitor(), { type: 'HEARTBEAT', url: 'ignored' });
    applyTypeDefaults(beat);
    expect(beat.url).toBe('');
  });
});
