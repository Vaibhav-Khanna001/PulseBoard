# 0001. PostgreSQL is the job queue

**Status:** Accepted

## Context

Every monitor has to be checked on its own interval, by however many processes are running, without two processes checking the same monitor at once and without losing the schedule on a restart. The usual answer is a queue such as Redis with BullMQ, with one delayed job per monitor.

## Decision

The schedule is a column. `monitors.next_check_at` says when each monitor is next due, and a partial index on it (`WHERE is_active`) serves one query that both picks and claims due monitors:

```sql
UPDATE monitors SET next_check_at = now() + make_interval(secs => interval_seconds)
 WHERE id IN (SELECT id FROM monitors
               WHERE is_active AND next_check_at <= now()
               ORDER BY next_check_at LIMIT $1
               FOR UPDATE SKIP LOCKED)
RETURNING id;
```

Each process ticks every 5 seconds and runs this. `SKIP LOCKED` makes concurrent claimers pass over rows another transaction holds, so they divide the work instead of waiting for each other. The same pattern claims alert deliveries ([0002](0002-transactional-outbox-for-alerts.md)).

## Consequences

- One stateful dependency to run, back up and reason about. The schedule survives restarts and deploys because it is data.
- Editing a monitor's interval or pausing it is an ordinary `UPDATE`, not a job to find and reschedule.
- Claiming moves `next_check_at` forward before the check runs. If the process dies mid-check, that monitor waits one interval instead of being retried at once; that is the price of never checking twice.
- PostgreSQL does the coordination, so it is the ceiling. The [benchmark](../benchmark.md) measures where that ceiling is; at that point the claim query, not a missing queue, is what to optimise.
- An integration test runs eight concurrent claimers over 200 due monitors and fails if any monitor is handed out twice.
