# 0002. Alerts go through a transactional outbox

**Status:** Accepted (replaces in-process delivery after commit)

## Context

The first version sent an alert from memory once the transaction that opened an incident had committed. It never announced a rolled-back change, but an alert in flight when the process stopped (a deploy, a crash, a free-tier instance going to sleep) was lost, and a receiver that was down for more than three quick retries never got it. With several replicas, delivery also depended on the one replica that happened to record the change.

## Decision

The transaction that records a check also inserts one `alert_outbox` row per subscribed channel. The alert exists if and only if the change committed.

A dispatcher in every worker claims due rows the same way the scheduler claims monitors:

```sql
UPDATE alert_outbox SET attempts = attempts + 1, next_attempt_at = now() + interval '60 seconds'
 WHERE id IN (SELECT id FROM alert_outbox
               WHERE delivered_at IS NULL AND failed_at IS NULL AND next_attempt_at <= now()
               ORDER BY id LIMIT $1 FOR UPDATE SKIP LOCKED)
RETURNING ...;
```

The 60 s `next_attempt_at` is a lease: if the replica dies mid-send, another one picks the row up when it expires. A result sets `delivered_at`, or schedules a retry after 10 s, 30 s, 2 min, 10 min and 30 min, or after the 6th attempt (or at once for a 4xx other than 429) sets `failed_at`. After a commit the recording process nudges its dispatcher, so alerts usually leave within a second rather than at the next 5 s poll.

## Consequences

- Delivery is **at least once**. A replica that dies after the receiver answered but before marking the row sends it again. Every attempt carries the same `x-pulseboard-delivery` ID so receivers can drop duplicates; exactly once is not achievable over HTTP without the receiver's help.
- Order is by row ID per dispatcher batch, not guaranteed across channels.
- The backlog is observable: `/api/metrics` exports pending count and the age of the oldest alert.
- The table grows; finished rows are deleted after 7 days, and a partial index keeps the dispatcher's query on undelivered rows only.
- Tests cover rollback (no row), retry with backoff, give-up rules, lease expiry, purge, and two concurrent dispatchers delivering 20 alerts exactly once each.
