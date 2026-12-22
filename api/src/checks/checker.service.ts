import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Monitor } from '../monitors/monitor.entity.js';
import { privateAddressOf } from './url-guard.js';

export interface CheckOutcome {
  isUp: boolean;
  statusCode: number | null;
  /** Time until the response headers arrived; null when no response arrived. */
  responseTimeMs: number | null;
  error: string | null;
}

export type CheckTarget = Pick<Monitor, 'url' | 'method' | 'timeoutMs' | 'expectedStatus'>;

const MAX_REDIRECTS = 5;
const USER_AGENT = 'PulseBoard/1.0 (uptime monitor)';

@Injectable()
export class CheckerService {
  /** BLOCK_PRIVATE_URLS=true: refuse private addresses (public deployments). */
  blockPrivateAddresses: boolean;
  /** The API's own demo endpoints stay reachable while private addresses are blocked. */
  private readonly ownOrigin: string;

  constructor(config: ConfigService) {
    this.blockPrivateAddresses = config.get<string>('BLOCK_PRIVATE_URLS') === 'true';
    this.ownOrigin = `http://localhost:${config.get<string>('PORT') ?? '3000'}`;
  }

  /** Runs one HTTP check. Never throws: every failure becomes a "down" outcome. */
  async check(target: CheckTarget): Promise<CheckOutcome> {
    const started = performance.now();
    // One deadline for the whole check, redirects included, so one slow
    // endpoint cannot stall the others.
    const signal = AbortSignal.timeout(target.timeoutMs);
    try {
      let url = target.url;
      let res: Response | undefined;
      // Redirects are followed one hop at a time so every hop passes the address check.
      for (let hop = 0; !res; hop++) {
        const blocked = await this.blockedAddress(url);
        if (blocked) return down(`Blocked: ${blocked} is a private address`);

        const hopRes = await fetch(url, {
          method: target.method,
          redirect: 'manual',
          signal,
          headers: { 'user-agent': USER_AGENT },
        });
        // Only the status matters. Cancelling the body frees the socket straight away;
        // leaving it unread leaks connections under load.
        await hopRes.body?.cancel();

        const location = hopRes.headers.get('location');
        if (hopRes.status < 300 || hopRes.status >= 400 || !location) res = hopRes;
        else if (hop === MAX_REDIRECTS) return down(`More than ${MAX_REDIRECTS} redirects`);
        else url = new URL(location, url).href;
      }

      const responseTimeMs = Math.round(performance.now() - started);
      const isUp = target.expectedStatus
        ? res.status === target.expectedStatus
        : res.status < 400;
      return {
        isUp,
        statusCode: res.status,
        responseTimeMs,
        error: isUp ? null : `HTTP ${res.status}`,
      };
    } catch (err) {
      return down(describeFetchError(err, target.timeoutMs));
    }
  }

  private async blockedAddress(url: string): Promise<string | null> {
    if (!this.blockPrivateAddresses || new URL(url).origin === this.ownOrigin) return null;
    return privateAddressOf(url);
  }
}

function down(error: string): CheckOutcome {
  return { isUp: false, statusCode: null, responseTimeMs: null, error };
}

/** Turns fetch's generic errors into a short, readable cause for the incident log. */
export function describeFetchError(err: unknown, timeoutMs: number): string {
  if (!(err instanceof Error)) return 'Unknown error';
  if (err.name === 'TimeoutError') return `Timeout after ${timeoutMs} ms`;
  // Node reports every network failure as "fetch failed"; the real reason is on
  // err.cause: a code (ECONNREFUSED, ENOTFOUND, ...) or, for failures with no
  // code such as a port the Fetch standard blocks, a message ("bad port").
  const cause = (err as Error & { cause?: { code?: string; message?: string } }).cause;
  return cause?.code ?? cause?.message ?? err.message;
}
