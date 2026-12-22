import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import type { Monitor } from '../../monitors/monitor.entity.js';
import { isPrivateAddress } from '../url-guard.js';

export interface CheckOutcome {
  isUp: boolean;
  statusCode: number | null;
  /** Time until the first answer (HTTP headers, TCP connect, DNS reply); null when none came. */
  responseTimeMs: number | null;
  error: string | null;
  /** TLS checks only: when the server's certificate expires. */
  certExpiresAt?: Date;
}

/** The monitor fields a check reads. Settings of other types may be missing. */
export type CheckTarget = Pick<Monitor, 'url' | 'method' | 'timeoutMs' | 'expectedStatus'> &
  Partial<
    Pick<
      Monitor,
      | 'type'
      | 'keyword'
      | 'jsonPath'
      | 'jsonExpected'
      | 'dnsRecordType'
      | 'dnsExpected'
      | 'tlsMinDays'
      | 'intervalSeconds'
      | 'lastHeartbeatAt'
    >
  >;

/** One way of checking a target (strategy pattern): one class per monitor type. */
export interface Probe {
  /** May throw; CheckerService turns any error into a "down" outcome. */
  run(target: CheckTarget, signal: AbortSignal): Promise<CheckOutcome>;
}

export interface ProbeOptions {
  /** BLOCK_PRIVATE_URLS=true: refuse private addresses (public deployments). */
  blockPrivateAddresses: boolean;
  /** The API's own origin (demo endpoints), allowed even when private addresses are blocked. */
  ownOrigin: string;
}

export function down(error: string): CheckOutcome {
  return { isUp: false, statusCode: null, responseTimeMs: null, error };
}

export type Resolved = { address: string } | { error: string };

/**
 * Resolves a host once and applies the private-address rule to the result. TCP and
 * TLS probes then connect to exactly this address, so a DNS answer that changes a
 * moment later (DNS rebinding) cannot redirect them.
 */
export async function resolveHost(host: string, options: ProbeOptions): Promise<Resolved> {
  const bare = host.replace(/^\[|\]$/g, '');
  let address = bare;
  if (!isIP(bare)) {
    try {
      // IPv4 first: hosts often publish AAAA records that a server without IPv6 egress
      // (common on hosting platforms) cannot reach.
      address = (await lookup(bare, { order: 'ipv4first' })).address;
    } catch (err) {
      return { error: (err as { code?: string }).code ?? 'DNS lookup failed' };
    }
  }
  if (options.blockPrivateAddresses && isPrivateAddress(address)) {
    return { error: `Blocked: ${address} is a private address` };
  }
  return { address };
}

/** Rejects when the signal fires, so socket probes honour the same deadline as fetch. */
export function onAbort(signal: AbortSignal, cleanup: () => void): Promise<never> {
  return new Promise((_, reject) => {
    const fail = () => {
      cleanup();
      reject(Object.assign(new Error('Timed out'), { name: 'TimeoutError' }));
    };
    if (signal.aborted) fail();
    else signal.addEventListener('abort', fail, { once: true });
  });
}
