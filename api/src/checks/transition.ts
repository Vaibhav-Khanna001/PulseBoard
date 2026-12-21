import type { MonitorStatus } from '../monitors/monitor.types.js';

export type IncidentAction = 'OPEN' | 'RESOLVE' | 'NONE';

export interface TransitionInput {
  status: MonitorStatus;
  consecutiveFailures: number;
  failureThreshold: number;
}

export interface TransitionResult {
  status: MonitorStatus;
  consecutiveFailures: number;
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
 * - PAUSED monitors are never changed by a check result.
 */
export function evaluateTransition(m: TransitionInput, isUp: boolean): TransitionResult {
  if (m.status === 'PAUSED') {
    return { status: 'PAUSED', consecutiveFailures: m.consecutiveFailures, incident: 'NONE' };
  }

  if (isUp) {
    return {
      status: 'UP',
      consecutiveFailures: 0,
      incident: m.status === 'DOWN' ? 'RESOLVE' : 'NONE',
    };
  }

  const failures = m.consecutiveFailures + 1;
  if (m.status !== 'DOWN' && failures >= m.failureThreshold) {
    return { status: 'DOWN', consecutiveFailures: failures, incident: 'OPEN' };
  }
  return { status: m.status, consecutiveFailures: failures, incident: 'NONE' };
}
