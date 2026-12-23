# 0007. Live updates use PostgreSQL LISTEN/NOTIFY and Server-Sent Events

**Status:** Accepted (replaces polling every 10 s as the primary update path)

## Context

The dashboard and status page polled every 10 s. A status change could take 10 s to show, and every open tab asked for the full monitor list six times a minute whether or not anything had changed. Checks run in worker processes (ADR 0005), while browsers talk to API processes, so a worker has to reach every API replica that holds a browser connection.

Options considered:

- **Faster polling.** No new parts, but the cost grows with open tabs, and a change still waits for the next poll.
- **Redis pub/sub.** The standard answer, but a new service to run, secure and monitor, for messages that are a few hundred bytes.
- **WebSockets.** Two-way, which the UI does not need, and harder to pass through proxies and the free hosting tier.
- **PostgreSQL `LISTEN/NOTIFY` with Server-Sent Events.** Uses the database every process already has. SSE is one HTTP response that stays open, which browsers reconnect by themselves.

## Decision

The transaction that records a check calls `pg_notify('pulseboard_events', …)` with the monitor's ID, name and status (and the previous status when it changed). PostgreSQL delivers a notification only when the transaction commits, so a rolled-back check is never announced, and its order matches the commit order.

Each API process keeps one dedicated connection that `LISTEN`s, outside the TypeORM pool, and reconnects with backoff from 1 s to 30 s. Events go into one shared RxJS stream. Plain check events are throttled to one a second; status changes always pass. `GET /api/events` streams them to browsers as SSE, with a ping every 20 s so proxies keep the connection open.

The event only says *what* changed; the browser then refetches through the normal REST queries. Data stays in one place and one shape, and an event that is lost costs only freshness.

The client counts as live only once events actually arrive. Until then, and whenever the stream errors or goes 45 s without a message (a proxy that buffers the response), it falls back to polling every 10 s and tries the stream again later. While live, it still polls once a minute to catch changes that no check announces, such as a pause or an edit made in another tab.

## Consequences

- Status changes reach every open dashboard and status page about a second after the check commits, with no new infrastructure. A status change also shows a toast.
- `NOTIFY` is fire and forget: events sent while a browser or an API process is disconnected are gone. The client refetches when the stream (re)connects, so it never shows stale data for long.
- Each API process holds one extra database connection. A notification payload is limited to 8000 bytes; ours are under 200.
- With many tabs open, each event makes each tab refetch. That is still far fewer requests than polling every 10 s, and the 1 s throttle caps it during a burst of checks.
- `/api/metrics` exports the number of open streams (`pulseboard_sse_clients`).
- Tests cover a commit delivering an event, a rollback delivering none, a real check publishing its status change, and the stream over HTTP; the throttling has marble tests, and browser tests cover the toast and the fallback.
