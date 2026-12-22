import { MONITOR_LIMITS } from '../../monitors/monitor.types.js';
import type { CheckOutcome, CheckTarget, Probe } from './probe.js';

/** Allowance for a job that pings a little late, and for scheduler timing. */
export const HEARTBEAT_GRACE_SECONDS = 30;

/**
 * HEARTBEAT monitors are pushed, not pulled: the monitored job calls its ping URL.
 * A check only asks whether a ping arrived within the last interval (plus grace).
 */
export class HeartbeatProbe implements Probe {
  constructor(private readonly now: () => Date = () => new Date()) {}

  run(target: CheckTarget): Promise<CheckOutcome> {
    const interval = target.intervalSeconds ?? MONITOR_LIMITS.intervalSeconds.default;
    const last = target.lastHeartbeatAt;
    const ageSeconds = last ? (this.now().getTime() - last.getTime()) / 1000 : Infinity;
    const isUp = ageSeconds <= interval + HEARTBEAT_GRACE_SECONDS;
    const error = isUp
      ? null
      : last
        ? `No heartbeat for ${Math.round(ageSeconds)} s (expected every ${interval} s)`
        : 'No heartbeat received yet';
    return Promise.resolve({ isUp, statusCode: null, responseTimeMs: null, error });
  }
}
