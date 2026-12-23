import type { EntityManager } from 'typeorm';
import type { MonitorStatus } from '../monitors/monitor.types.js';

/** The PostgreSQL channel that carries live events from any process to the API. */
export const EVENTS_CHANNEL = 'pulseboard_events';

/** A check was recorded. `previousStatus` is set only when the status changed. */
export interface CheckEvent {
  type: 'check';
  monitorId: string;
  name: string;
  status: MonitorStatus;
  previousStatus?: MonitorStatus;
}

export type LiveEvent = CheckEvent;

/**
 * Publishes an event inside the caller's transaction. PostgreSQL delivers a
 * NOTIFY only when that transaction commits, so listeners never hear about a
 * check that was rolled back, whichever replica recorded it.
 */
export async function publish(em: EntityManager, event: LiveEvent): Promise<void> {
  await em.query('SELECT pg_notify($1, $2)', [EVENTS_CHANNEL, JSON.stringify(event)]);
}

/** Parses a notification payload; anything malformed is dropped, never thrown. */
export function parseEvent(payload: string | undefined): LiveEvent | null {
  try {
    const e = JSON.parse(payload ?? '') as Partial<CheckEvent>;
    return e.type === 'check' && typeof e.monitorId === 'string' && typeof e.status === 'string'
      ? (e as CheckEvent)
      : null;
  } catch {
    return null;
  }
}
