import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { MonitorType } from '../monitors/monitor.types.js';
import { DnsProbe } from './probes/dns.probe.js';
import { HeartbeatProbe } from './probes/heartbeat.probe.js';
import { HttpProbe } from './probes/http.probe.js';
import { down } from './probes/probe.js';
import type { CheckOutcome, CheckTarget, Probe, ProbeOptions } from './probes/probe.js';
import { TcpProbe } from './probes/tcp.probe.js';
import { TlsProbe } from './probes/tls.probe.js';

export type { CheckOutcome, CheckTarget } from './probes/probe.js';

/** Runs one check of any monitor type, picking the probe for its type. */
@Injectable()
export class CheckerService {
  private readonly probes: Record<MonitorType, Probe>;

  constructor(config: ConfigService) {
    const options: ProbeOptions = {
      blockPrivateAddresses: config.get<string>('BLOCK_PRIVATE_URLS') === 'true',
      ownOrigin: `http://localhost:${config.get<string>('PORT') ?? '3000'}`,
    };
    const http = new HttpProbe(options);
    this.probes = {
      HTTP: http,
      KEYWORD: http,
      JSON: http,
      TCP: new TcpProbe(options),
      DNS: new DnsProbe(),
      TLS: new TlsProbe(options),
      HEARTBEAT: new HeartbeatProbe(),
    };
  }

  /** Never throws: every failure becomes a "down" outcome with a readable cause. */
  async check(target: CheckTarget): Promise<CheckOutcome> {
    // One deadline for the whole check (redirects included), so a slow target cannot stall others.
    const signal = AbortSignal.timeout(target.timeoutMs);
    try {
      return await this.probes[target.type ?? 'HTTP'].run(target, signal);
    } catch (err) {
      return down(describeFetchError(err, target.timeoutMs));
    }
  }
}

/** Turns network errors into a short, readable cause for the incident log. */
export function describeFetchError(err: unknown, timeoutMs: number): string {
  if (!(err instanceof Error)) return 'Unknown error';
  if (err.name === 'TimeoutError' || err.name === 'AbortError')
    return `Timeout after ${timeoutMs} ms`;
  // fetch reports every network failure as "fetch failed"; the real reason is on
  // err.cause: a code (ECONNREFUSED, ENOTFOUND, ...) or, for failures with no code
  // such as a port the Fetch standard blocks, a message ("bad port"). Socket probes
  // throw errors that carry the code themselves.
  const cause = (err as Error & { cause?: { code?: string; message?: string } }).cause;
  return cause?.code ?? cause?.message ?? (err as Error & { code?: string }).code ?? err.message;
}
