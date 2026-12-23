import { asyncScheduler, filter, merge, throttleTime } from 'rxjs';
import type { Observable, SchedulerLike } from 'rxjs';
import type { LiveEvent } from './live-event.js';

/**
 * Status changes pass straight through; ordinary check events, which only tell
 * the browser "something changed, refetch", are cut to at most one per window.
 * At 20,000 monitors that is 1 event a second per browser instead of 333.
 */
export function coalesce(
  source: Observable<LiveEvent>,
  windowMs = 1000,
  scheduler: SchedulerLike = asyncScheduler,
): Observable<LiveEvent> {
  const changes = source.pipe(filter((e) => e.previousStatus !== undefined));
  const plain = source.pipe(
    filter((e) => e.previousStatus === undefined),
    throttleTime(windowMs, scheduler, { leading: true, trailing: true }),
  );
  return merge(changes, plain);
}
