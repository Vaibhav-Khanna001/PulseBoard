# Architecture decision records

Short records of the decisions that shape PulseBoard: the context, what was decided, and what it costs. Each is written for a reviewer who wants to know *why* the code looks the way it does.

| # | Decision | Status |
|---|---|---|
| [0001](0001-postgres-as-the-job-queue.md) | PostgreSQL is the job queue (`FOR UPDATE SKIP LOCKED`), not Redis | Accepted |
| [0002](0002-transactional-outbox-for-alerts.md) | Alerts go through a transactional outbox | Accepted |
| [0003](0003-hourly-rollups-with-latency-histograms.md) | Long ranges read hourly roll-ups with latency histograms | Accepted |
| [0004](0004-multi-window-burn-rate-alerts.md) | SLO alerts use multi-window burn rates | Accepted |
| [0005](0005-api-and-worker-roles-in-one-image.md) | API and worker are roles of one image, not separate services | Accepted |
| [0006](0006-ssrf-guard-checks-every-hop.md) | The SSRF guard resolves and checks every hop | Accepted |
| [0007](0007-live-updates-with-listen-notify-and-sse.md) | Live updates use PostgreSQL LISTEN/NOTIFY and Server-Sent Events, not Redis | Accepted |
| [0008](0008-accounts-roles-and-audit-without-an-auth-library.md) | Accounts, roles and the audit log without an auth library | Accepted |
