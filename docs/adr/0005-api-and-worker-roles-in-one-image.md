# 0005. API and worker are roles of one image

**Status:** Accepted

## Context

At first the REST API and the background jobs (scheduler, alert dispatcher, roll-ups, retention, maintenance sync) ran in one process. A burst of slow checks then competes with API requests for the same event loop and connection pool, and adding capacity for checks also adds API servers nobody needs. The usual fix is to split them into separate services, which brings a second codebase or package, a second build and shared-code versioning.

## Decision

Keep one codebase and one Docker image, and choose the role at start-up with `APP_ROLE`:

| Role | HTTP | Background jobs |
|---|---|---|
| `all` (default) | the whole API | all |
| `api` | the whole API | none (the schedule module is not loaded) |
| `worker` | only `/api/health`, `/api/metrics` and the demo endpoints | all |

Docker Compose runs one `api` and one `worker`, so `docker compose up --scale worker=3` adds checking capacity alone. Workers need no coordination of their own: they already share work through `SKIP LOCKED` claims ([0001](0001-postgres-as-the-job-queue.md), [0002](0002-transactional-outbox-for-alerts.md)). The free Render deployment keeps `all`, because a free plan has no background workers.

## Consequences

- One build, one artifact, one set of migrations. The `api` container runs migrations at start-up and the worker waits for it to be healthy.
- A worker serves its own Prometheus metrics, because check counters live in the process that runs the checks; scrape every process.
- "Check now" still runs in the `api` process. It is one check on demand, and moving it would add a round trip through the database for no gain.
- An unknown `APP_ROLE` stops the process at start-up rather than silently running everything.
- The [benchmark](../benchmark.md) runs on this layout and measures what one worker and several workers sustain.
