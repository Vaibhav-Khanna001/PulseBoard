import type { MonitorStatus } from '../monitors/monitor.types.js';

export type IncidentAction = 'OPEN' | 'RESOLVE' | 'NONE';

export interface TransitionInput {
  status: MonitorStatus;
  consecutiveFailures: number;
  consecutiveSlow: number;
  failureThreshold: number;
}

export interface TransitionResult {
  status: MonitorStatus;
  consecutiveFailures: number;
  consecutiveSlow: number;
  incident: IncidentAction;
}

/**
 * Decides a monitor's next state from the result of one check.
 *
 * Pure (no I/O), so every rule is unit-tested in isolation:
 * - A monitor goes DOWN only after `failureThreshold` failures in a row,
 *   so a single network blip does not open an incident (flap resistance).
 * - An incident opens exactly once, when the monitor first goes DOWN,
 *   and resolves on the first successful check after that.
 * - A successful but slow check (`isSlow`: over the degraded threshold) counts
 *   towards DEGRADED, again only after `failureThreshold` in a row; one fast
 *   success makes it UP. A failure leaves the slow count alone, so a blip
 *   does not bounce a degraded monitor to UP and back. DEGRADED never opens
 *   an incident: the service still answers.
 * - PAUSED and MAINTENANCE monitors are never changed by a check result (a
 *   check may still be in flight when a maintenance window starts).
 */
export function evaluateTransition(
  m: TransitionInput,
  isUp: boolean,
  isSlow = false,
): TransitionResult {
  const unchanged = {
    consecutiveFailures: m.consecutiveFailures,
    consecutiveSlow: m.consecutiveSlow,
  };
  if (m.status === 'PAUSED' || m.status === 'MAINTENANCE') {
    return { status: m.status, ...unchanged, incident: 'NONE' };
  }

  if (isUp) {
    const slow = isSlow ? m.consecutiveSlow + 1 : 0;
    return {
      status: slow >= m.failureThreshold ? 'DEGRADED' : 'UP',
      consecutiveFailures: 0,
      consecutiveSlow: slow,
      incident: m.status === 'DOWN' ? 'RESOLVE' : 'NONE',
    };
  }

  const failures = m.consecutiveFailures + 1;
  const counts = { consecutiveFailures: failures, consecutiveSlow: m.consecutiveSlow };
  if (m.status !== 'DOWN' && failures >= m.failureThreshold) {
    return { status: 'DOWN', ...counts, incident: 'OPEN' };
  }
  return { status: m.status, ...counts, incident: 'NONE' };
}
