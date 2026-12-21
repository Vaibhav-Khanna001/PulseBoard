import { Injectable } from '@nestjs/common';
import type { Monitor } from '../monitors/monitor.entity.js';

export interface CheckOutcome {
  isUp: boolean;
  statusCode: number | null;
  /** Time until the response headers arrived; null when no response arrived. */
  responseTimeMs: number | null;
  error: string | null;
}

export type CheckTarget = Pick<Monitor, 'url' | 'method' | 'timeoutMs' | 'expectedStatus'>;

@Injectable()
export class CheckerService {
  /** Runs one HTTP check. Never throws: every failure becomes a "down" outcome. */
  async check(target: CheckTarget): Promise<CheckOutcome> {
    const started = performance.now();
    try {
      const res = await fetch(target.url, {
        method: target.method,
        redirect: 'follow',
        // Each check has its own deadline, so one slow endpoint cannot stall the others.
        signal: AbortSignal.timeout(target.timeoutMs),
        headers: { 'user-agent': 'PulseBoard/1.0 (uptime monitor)' },
      });
      // Only the status matters. Cancelling the body frees the socket straight away;
      // leaving it unread leaks connections under load.
      await res.body?.cancel();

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
      return {
        isUp: false,
        statusCode: null,
        responseTimeMs: null,
        error: describeFetchError(err, target.timeoutMs),
      };
    }
  }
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
