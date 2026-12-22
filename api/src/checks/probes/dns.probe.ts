import { Resolver } from 'node:dns/promises';
import { down, onAbort } from './probe.js';
import type { CheckOutcome, CheckTarget, Probe } from './probe.js';
import type { DnsRecordType } from '../../monitors/monitor.types.js';

export type ResolveFn = (host: string, type: DnsRecordType, timeoutMs: number) => Promise<string[]>;

/** Resolves with Node's resolver and turns every record type into plain strings. */
export const resolveRecords: ResolveFn = async (host, type, timeoutMs) => {
  const resolver = new Resolver({ timeout: timeoutMs, tries: 1 });
  switch (type) {
    case 'MX':
      return (await resolver.resolveMx(host)).map((r) => r.exchange);
    case 'TXT':
      return (await resolver.resolveTxt(host)).map((chunks) => chunks.join(''));
    default:
      return resolver.resolve(host, type);
  }
};

/** Names compare case-insensitively and with or without the trailing root dot. */
const normalize = (value: string) => value.trim().toLowerCase().replace(/\.$/, '');

/**
 * DNS monitors: up when the record exists, and when an expected answer is set, one
 * of the answers equals it. No connection is made to the answer, so the private-
 * address rule does not apply here.
 */
export class DnsProbe implements Probe {
  constructor(private readonly resolve: ResolveFn = resolveRecords) {}

  async run(target: CheckTarget, signal: AbortSignal): Promise<CheckOutcome> {
    const type = target.dnsRecordType ?? 'A';
    const started = performance.now();
    let answers: string[];
    try {
      answers = await Promise.race([
        this.resolve(target.url, type, target.timeoutMs),
        onAbort(signal, () => undefined),
      ]);
    } catch (err) {
      const code = (err as { code?: string }).code;
      if (code === 'ENODATA' || code === 'ENOTFOUND') return down(`No ${type} record (${code})`);
      throw err;
    }
    const responseTimeMs = Math.round(performance.now() - started);
    if (answers.length === 0) return down(`No ${type} record`);

    const expected = target.dnsExpected;
    if (expected && !answers.some((a) => normalize(a) === normalize(expected))) {
      const shown = answers.slice(0, 3).join(', ') + (answers.length > 3 ? ', …' : '');
      return { ...down(`Expected ${expected}, got ${shown}`), responseTimeMs };
    }
    return { isUp: true, statusCode: null, responseTimeMs, error: null };
  }
}
