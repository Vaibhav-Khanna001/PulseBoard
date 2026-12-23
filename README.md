<div align="center">

# PulseBoard

**Self-hosted uptime monitoring and public status pages that start with one `docker compose up`.**

<p>
  <a href="https://pulseboard-kpt0.onrender.com"><b>Live demo</b></a> ·
  <a href="https://pulseboard-kpt0.onrender.com/status">Public status page</a> ·
  <a href="https://pulseboard-kpt0.onrender.com/api/docs">API docs</a>
</p>

<sub>Visitors can browse everything; changes need a login. Free hosting: after a quiet spell the first visit takes about a minute while the server wakes up.</sub>

<p>
  <a href="https://github.com/Vaibhav-Khanna001/PulseBoard/actions/workflows/ci.yml"><img src="https://github.com/Vaibhav-Khanna001/PulseBoard/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI status" /></a>
  <img src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black" alt="React 19" />
  <img src="https://img.shields.io/badge/NestJS-12-E0234E?logo=nestjs&logoColor=white" alt="NestJS 12" />
  <img src="https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white" alt="PostgreSQL 16" />
  <img src="https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white" alt="TypeScript strict" />
  <img src="https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white" alt="Docker Compose" />
  <img src="https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white" alt="Vite 8" />
  <img src="https://img.shields.io/badge/tests-Vitest-6E9F18?logo=vitest&logoColor=white" alt="Tested with Vitest" />
  <img src="https://img.shields.io/badge/license-MIT-green" alt="MIT license" />
</p>

<p>
  <a href="#quick-start">Quick start</a> ·
  <a href="#deploying">Deploying</a> ·
  <a href="#screenshots">Screenshots</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#engineering-highlights">Engineering highlights</a> ·
  <a href="#testing">Testing</a> ·
  <a href="#api">API</a>
</p>

</div>

PulseBoard checks your websites and APIs on a schedule and records their response times. It detects outages automatically and publishes a status page you can share with your customers.

<p align="center">
  <img src="docs/dashboard.png" alt="PulseBoard dashboard: Up, Degraded, Down and Paused counts, search and filters, and monitors grouped into sections, each with a status badge, 24-hour uptime, last response time and a bar of its last 30 checks" width="900" />
</p>

## The problem

Small teams usually learn that their site is down from a customer. Hosted monitoring and status-page products solve this, but they charge per monitor or per seat, and your service health then depends on someone else's product. PulseBoard is a small, self-hosted alternative: one command starts the monitor, the dashboard and the public status page.

## Features

- **Seven check types:** HTTP status (GET or HEAD, expected status code), page contains text, JSON value at a path, TCP port, DNS record (A, AAAA, CNAME, MX, TXT, NS), TLS certificate expiry, and **heartbeat** for cron jobs, where the job calls PulseBoard and silence means DOWN. Each monitor has its own interval (10 s to 24 h) and timeout.
- **Groups:** monitors are organised into named sections on the dashboard and the public status page.
- **Automatic incidents:** a monitor goes DOWN only after N failures in a row, so a single blip does not raise an alarm. The incident closes by itself when the endpoint recovers.
- **Notification channels:** Slack, Discord, Microsoft Teams, any JSON webhook, or email (through Resend). Define a channel once, pick which events it gets (down and recovered, slow responses, SLO burn rate) and link it to any number of monitors. Alerts go through a transactional outbox, so none are lost to a crash or a receiver that is down, and plain webhooks are signed with HMAC-SHA256 so receivers can prove they came from PulseBoard. A **Send test** button checks each channel.
- **Degraded, not just down:** give a monitor a latency threshold, and slow answers in a row turn it DEGRADED (no incident, but the status page says "Degraded performance").
- **SLOs and error budgets:** set a target such as 99.9 % over 30 days and see how much of the error budget is left, how fast it is burning over 5 minutes to 6 hours, and get paged by multi-window burn-rate alerts, the method from Google's SRE workbook.
- **Analytics:** uptime %, average, p50, p95 and p99 latency, and latency percentiles over the last hour, day, week, 30 days or 90 days.
- **Public status page** at `/status`: an overall health banner, services by group with 90 days of daily uptime each, upcoming maintenance and recent incidents. It never exposes internal URLs or error details.
- **Incident updates:** post Investigating, Identified, Monitoring or Resolved notes on an incident. Visitors see the timeline on the status page and on a paged incident history at `/status/history`.
- **Maintenance windows:** schedule planned work for one or more monitors. During the window they are not checked, show Maintenance, and raise no incidents or alerts; the status page announces it in advance.
- **Status badges:** SVG badges for a README or wiki (`status` or `uptime 30d | 99.95%`), with ready-to-paste Markdown on each public monitor's page.
- **Monitor controls:** pause, resume and "check now" for every monitor.
- **Live updates:** the dashboard and status page update about a second after a check, over Server-Sent Events, with a toast when a monitor goes down or recovers. If a proxy blocks the stream, they fall back to polling by themselves.
- **Dashboard tools:** search and filter by status and type (kept in the URL, so a filtered view can be shared), and a dark theme with its own colour steps that follows the OS or a toggle.
- **Team accounts:** invite people by single-use link as Viewer, Editor or Owner. Viewers see internal pages, editors change monitors and alerts, and owners also manage people. An **audit log** shows who changed what, and when.
- **Safe to run in public:** logins protect every change while anyone can browse, private and internal addresses are refused, and raw checks are kept for 7 days (hourly roll-ups keep 100 days of history).
- **Demo mode:** seeds 21 monitors in three groups, covering every check type: real services (GitHub, npm, PyPI, Cloudflare, public DNS resolvers, certificates) plus a simulated platform with flaky, slow and failing services and a heartbeat job that misses a run every 30 minutes.
- **API docs:** generated with Swagger at `/api/docs`.

## Screenshots

| Monitor detail | Public status page |
|---|---|
| <img src="docs/monitor-detail.png" alt="Monitor detail page: uptime and p50, p95 and p99 response-time tiles, an hour of response-time percentiles, and the error budget with burn rates over four windows" /> | <img src="docs/status-page.png" alt="Public status page: a partial outage banner, a scheduled maintenance notice, and services grouped into sections, each with its 90-day uptime and a bar of daily uptime" /> |
| Uptime, average and p95 latency, a response-time chart over 1 h, 24 h or 7 d, and every incident with its duration and cause. | What customers see: an overall banner and the last 60 checks per service. Internal URLs and private monitors never appear. |

## Quick start

You need Docker with Compose v2.

```bash
git clone https://github.com/Vaibhav-Khanna001/PulseBoard.git && cd PulseBoard
cp .env.example .env
docker compose up --build
```

| URL | What |
|---|---|
| http://localhost:8080 | Dashboard |
| http://localhost:8080/status | Public status page |
| http://localhost:8080/api/docs | Swagger UI |

**Try it:**
1. Open the dashboard. The demo monitors turn green within seconds.
2. Watch **Payments API (demo)**. It fails about 30% of the time, so within a couple of minutes it opens an incident and then resolves it.
3. Open its detail page to see the latency chart, p95 and incident history.
4. Open `/status` in another tab. That page is what your customers would see.
5. Add your own site with **Add monitor**.
6. Want alerts? Open **Alerts**, add a [Slack](https://api.slack.com/messaging/webhooks), [Discord](https://support.discord.com/hc/en-us/articles/228383668) or Teams webhook and click **Send test**, then tick the channel in a monitor's form.

Behind a company network and a monitor shows `UNABLE_TO_GET_ISSUER_CERT_LOCALLY`? See [Troubleshooting](#troubleshooting).

## Architecture

```mermaid
flowchart LR
    B[Browser] -->|"http :8080"| W[web: Nginx + React SPA]
    W -->|"/api/* reverse proxy"| API
    subgraph apisvc [api: APP_ROLE=api]
        API[REST controllers, auth, Swagger]
    end
    subgraph worksvc ["worker: APP_ROLE=worker (scale out)"]
        SCH[Scheduler: claims due monitors]
        CHK[Probes: HTTP, keyword, JSON, TCP, DNS, TLS, heartbeat]
        ALR[Alert dispatcher: outbox, retries with backoff]
        JOBS[Roll-ups, retention, maintenance sync, SLO burn rates]
    end
    API --> DB[(PostgreSQL 16)]
    SCH -->|"claim: FOR UPDATE SKIP LOCKED"| DB
    SCH --> CHK
    CHK --> EXT[Monitored endpoints]
    CHK -->|"check, status, incident and alert rows: one transaction"| DB
    DB -->|"claim due alerts: FOR UPDATE SKIP LOCKED"| ALR
    ALR -->|"signed POST or email"| HOOK[Slack, Discord, Teams, webhook or email]
    JOBS --> DB
    DB -.->|"LISTEN/NOTIFY on commit"| API
    API -.->|"Server-Sent Events"| W
```

One codebase and one Docker image run in two roles, chosen by `APP_ROLE` ([ADR 0005](docs/adr/0005-api-and-worker-roles-in-one-image.md)). The `api` container serves the REST API; `worker` containers run the scheduler and every other background job, so a burst of slow checks never slows the API, and checking capacity scales on its own. A single process with `APP_ROLE=all` (the default) does both, which is how the free Render deployment runs.

There is no queue and no timer per monitor. Each monitor's `next_check_at` is its place in the schedule, and every worker claims due monitors from PostgreSQL with `FOR UPDATE SKIP LOCKED` ([ADR 0001](docs/adr/0001-postgres-as-the-job-queue.md)), so the schedule survives restarts and workers divide the work without talking to each other. The reasoning behind the main design choices is in [docs/adr](docs/adr/README.md).

Browsers learn about changes without polling. The transaction that records a check also calls `pg_notify`, which PostgreSQL delivers only if the transaction commits. Each API process `LISTEN`s on one connection and streams the events to browsers as Server-Sent Events at `/api/events`. An event only says which monitor changed; the page then refetches through the normal API, so there is one source of truth ([ADR 0007](docs/adr/0007-live-updates-with-listen-notify-and-sse.md)).

### Scaling out

Add checking capacity without touching the API:

```bash
docker compose up -d --scale worker=3
```

Workers need no coordination of their own: PostgreSQL hands each due monitor to exactly one of them. This query shows the shortest gap between two checks of the same monitor:

```sql
SELECT m.name, m.interval_seconds, min(gap) AS shortest_gap
  FROM (SELECT monitor_id,
               checked_at - lag(checked_at) OVER (PARTITION BY monitor_id ORDER BY checked_at) AS gap
          FROM check_results) t
  JOIN monitors m ON m.id = t.monitor_id
 GROUP BY m.name, m.interval_seconds;
```

However many workers run, every gap stays within one 5-second tick of the monitor's interval, so no monitor is checked twice. The demo data is seeded exactly once, because the seed runs under a PostgreSQL advisory lock.

**Benchmark.** On a laptop, one worker kept **20,000 monitors on a 60 s schedule (337 checks/s)**, with a median gap of 60.7 s and the API answering in 48 ms at p95. The benchmark also found two scheduler bugs, now fixed: a cap of 10 checks/s per worker, and 60-second monitors that actually ran every 65 seconds. Method, numbers and limits are in [docs/benchmark.md](docs/benchmark.md); run it yourself with [`bench/benchmark.sh`](bench/benchmark.sh).

### Engineering highlights

| Decision | Why it matters |
|---|---|
| **Measured, not assumed** | A [benchmark script](bench/benchmark.sh) loads a running stack with 10,000–20,000 monitors and reports throughput, schedule accuracy and API latency. It found a 10 checks/s cap per worker and an interval drift that ran 60 s monitors every 65 s; both are fixed and covered by tests. [Results](docs/benchmark.md). |
| **API and worker roles in one image** | `APP_ROLE` makes the same build serve the API, run the background jobs, or both. Checks scale with `--scale worker=N` and never compete with API requests, with no second codebase to keep in step. A worker answers only its health check, its own metrics and the demo endpoints. |
| **Job claiming with `FOR UPDATE SKIP LOCKED`** | One SQL statement picks the due monitors and moves their `next_check_at` forward. Each replica skips rows that another replica has locked. The app can scale out without Redis or a queue, and no monitor is checked twice. An integration test runs eight concurrent claims over 200 due monitors and fails if any monitor is handed out twice. |
| **Flap-resistant incident state machine** | Status changes are computed by a pure, unit-tested function. A monitor has to fail `failure_threshold` times in a row before it goes DOWN. |
| **Invariants enforced by the database** | A unique partial index (`WHERE resolved_at IS NULL`) makes two open incidents for the same monitor impossible. Each check result, status change and incident is written in one transaction while the monitor row is locked; a test fires ten failing checks at once and expects exactly one incident. CHECK constraints reject out-of-range settings even if a code path skips validation. |
| **Transactional outbox for alerts** | The check that opens an incident writes one `alert_outbox` row per subscribed channel in the same transaction, so an alert exists exactly when its change was committed: never for a rolled-back change, never lost to a crash. A dispatcher claims due rows with `FOR UPDATE SKIP LOCKED` and a 60 s lease, so any replica can deliver and a replica that dies mid-send is retried by another. Failures back off from 10 s to 30 min over 6 attempts; a 4xx other than 429 gives up at once. Delivery is at least once, and every attempt carries the same `x-pulseboard-delivery` ID so receivers can drop duplicates. An integration test runs two dispatchers over 20 alerts and requires each to arrive exactly once; `/api/metrics` exports the backlog and the age of the oldest alert. |
| **Signed webhooks** | Each webhook channel gets its own secret, shown once when it is created. Requests carry `x-pulseboard-signature: t=<unix>,v1=<hex>`, an HMAC-SHA256 of `<t>.<body>`, the scheme Stripe uses. Receivers recompute it, compare in constant time and reject timestamps older than 5 minutes, which also stops replays. |
| **Write-only secrets** | Channel targets (Slack and Discord URLs contain a token; email addresses are personal) and signing secrets are never returned by the API or written to logs. Lists show only a hint such as the host name or `o•••@example.com`. A test checks that neither appears in any response. |
| **Check types behind one interface** | Every check type is a small probe class implementing one `Probe` interface (strategy pattern), and the checker picks one by the monitor's type. A probe never throws: every failure becomes a readable error such as `Certificate expires in 10 days (under 14)` or `status.indicator is "minor", expected "none"`. Type-specific settings are validated against the monitor as it will be after the change, so a PATCH cannot leave a TCP monitor with an HTTP URL. Response bodies are read up to 1 MB at most. |
| **Heartbeats for jobs that run on their own** | A heartbeat monitor gets a random 192-bit token. The job calls `/api/heartbeat/:token`; if no ping arrives within the interval plus a 30 s grace period, the monitor goes DOWN. The token is a secret: it never appears in monitor responses and only an admin can read it. |
| **No locks held during network calls** | The HTTP check runs first. The short transaction that records it starts only after the check finishes, so a slow endpoint never holds a database lock. |
| **Hourly roll-ups with latency histograms** | A job folds raw checks into one row per monitor per hour: counts, a latency sum, and a 24-bucket latency histogram. Sums and counts add up exactly across hours, so 30- and 90-day uptime and averages are exact; p95 is interpolated from the summed histograms, the way Prometheus's `histogram_quantile` does, and lands within 1–2 % of the exact value. The job is an idempotent upsert that recomputes the newest hour, runs on one replica at a time through `pg_try_advisory_xact_lock`, and raw checks are deleted only once their hour is final, so a failed run never loses history. |
| **Multi-window burn-rate alerts** | An SLO alert fires on how fast the error budget is being spent, not on single failures: a page when 2 % of the monthly budget goes in an hour (14.4x the sustainable rate over both 1 h and 5 m), a ticket at 6x over 6 h and 30 m. The long window proves the burn is real, the short one that it is still happening, so the alert clears soon after the problem stops. Uptime checks are sparse next to request traffic, so a level also needs two failures. The level last alerted on is stored and changed with a compare-and-set, so each change alerts once across replicas, and the all-clear goes out when the burn stops. The rules are pure functions with unit tests; an integration test replays known histories and expects exact burn rates. |
| **Maintenance in the scheduler's query** | A monitor in a window is left out by the same SQL that claims due work (`NOT EXISTS` against the windows table), so no check, incident or alert can slip through, whichever replica runs. A sync job every 15 s moves monitors into the MAINTENANCE status and back out; a monitor that still has an open incident returns as DOWN, the rest as PENDING with an immediate check. The status page's overall banner ignores monitors in maintenance. |
| **Keyset pagination for incident history** | `/status/incidents?before=` pages on `started_at` with an index, so page 50 costs the same as page 1, unlike `OFFSET`. Each page fetches one extra row to know whether there is another. Public incidents carry no internal cause text; only the updates an admin writes. |
| **Analytics in SQL** | The SQL queries compute the stats instead of JavaScript: p95 with `percentile_cont`, uptime with `count(*) FILTER (...)`, time buckets with `date_bin`, and the last N checks per monitor with a `LATERAL` join. A `(monitor_id, checked_at)` index backs all of them. |
| **Isolated, bounded checks** | Each check has its own timeout (`AbortSignal.timeout`) and runs in the background, up to 200 at once per replica, and the same monitor is never checked twice at the same time. A slow or dead endpoint never delays the others. |
| **Horizontal scaling, verified** | Three API replicas run side by side with no coordinator: no monitor is checked twice, and the demo seed runs once under `pg_advisory_xact_lock`. See [Scaling out](#scaling-out). |
| **Production-shaped containers** | Multi-stage images (API 353 MB, web 73 MB) and a non-root API user. nginx serves the SPA, caches hashed assets for a year and reverse-proxies `/api`, so the app is same-origin and needs no CORS. It resolves the API through Docker's DNS on each request, so it keeps working when the API container is replaced or scaled. Health checks and `depends_on: service_healthy` start the services in order: db, then api, then web. Once the images are built, every public monitor is green about 25 seconds after `docker compose up`. |
| **A UI that never overstates health** | Minutes where every check failed, or where no checks ran, show as gaps in the latency chart, not as zeros. When the API stops responding, the "Live" indicator switches to "Reconnecting", and pages keep their last data with a notice, then recover on their own. Validation rules live only on the server, and the form shows its messages. |
| **Small public bundle** | The detail page, the only one with charts, is lazy-loaded. The dashboard and public status page download 100 kB of gzipped JavaScript instead of 218 kB. |
| **Accounts and roles without an auth library** | Passwords are hashed with scrypt from Node's `crypto` at OWASP's minimum cost, and tokens are HMAC-signed with a key that includes the user's password hash. The guard looks the user up on every protected request, so removing someone or changing their password or role takes effect on their next request, which stateless JWTs cannot do without a deny list. A global guard defaults every write to Editor, so routes added later are protected too. The `ADMIN_PASSWORD` owner is restored at start-up, so a team can never lock itself out, and the API refuses to remove the last owner, under a row lock. Invite links are single-use, expire in 7 days, and only their SHA-256 is stored. [ADR 0008](docs/adr/0008-accounts-roles-and-audit-without-an-auth-library.md). |
| **An audit log that writes itself** | Write routes carry one decorator, `@Audit('monitor.deleted')`. An interceptor records the actor, action and target after the handler succeeds, reading a deleted target's name first, and copies names in so the history survives deletions. Failed and refused requests leave no entry, and request bodies, which can hold passwords and webhook URLs, are never stored. |
| **SSRF guard** | The server fetches URLs that users supply, so with `BLOCK_PRIVATE_URLS=true` it resolves each host and refuses private, loopback and link-local addresses, including the cloud metadata endpoint. Redirects are followed one hop at a time so a public URL cannot redirect into the private network. TCP and TLS checks resolve the host once, apply the same rule, and connect to exactly that address, so a second DNS answer cannot redirect them. |
| **Versioned migrations, applied once** | The schema comes only from TypeORM migrations in `api/src/migrations`. They run at start-up under a PostgreSQL advisory lock, so replicas that boot together apply each migration exactly once. The baseline adopts databases created by earlier schema sync, so upgrading keeps existing data. |
| **Live updates without new infrastructure** | Workers and API processes share no memory, so events travel through PostgreSQL's `LISTEN/NOTIFY` rather than Redis. A notification is sent only when the check's transaction commits, so a rolled-back change is never announced. Status changes always go out; routine check events are throttled to one a second with RxJS, so a burst of checks costs each browser one refetch. The browser counts as live only once events actually arrive: if a proxy buffers the stream, a watchdog notices within 45 s and the page polls every 10 s instead, then tries the stream again. Integration tests prove that a commit is announced and a rollback is not. |
| **Observability built in** | Production logs are one JSON object per line, with authorization headers and passwords redacted. Every response carries an `X-Request-Id` (kept from a load balancer when it sends one), and each request logs its ID, route, status and duration. `/api/metrics` serves Prometheus metrics: checks by result, check duration, alert deliveries, API latency by route, monitors by status, scheduler backlog and open event streams. No metric label holds a monitor name or URL. |
| **Hardened HTTP surface** | helmet's security headers on the API, a strict Content-Security-Policy on the web app (nginx and Render), and per-IP rate limits (`RATE_LIMIT_PER_MINUTE`, 429 beyond it). |
| **Safe public surface** | `/status` returns only the monitors marked public, and never their URLs. |
| **Typed end to end** | TypeScript `strict` in both apps, with no `any`. The OpenAPI document is generated from the DTOs, and whole numbers are typed as integers. |
| **CI on every push** | GitHub Actions runs lint, type checks, builds and the unit and integration tests (against a PostgreSQL 16 service container), then builds both Docker images, starts the whole stack, smoke-tests it through nginx and runs the Playwright browser tests against it. |

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 19, TypeScript, Vite 8, TanStack Query, React Router, Recharts, Tailwind CSS |
| Backend | NestJS 12 (ESM), TypeORM, @nestjs/schedule, class-validator, Swagger |
| Database | PostgreSQL 16 |
| Infrastructure | Docker, Docker Compose, Nginx; Render and Neon for the free deployment |
| Quality | Vitest, Supertest, oxlint (type-aware), TypeScript strict, GitHub Actions |

## Data model

```mermaid
erDiagram
    MONITORS ||--o{ CHECK_RESULTS : records
    MONITORS ||--o{ INCIDENTS : opens
    MONITORS ||--o{ CHECK_ROLLUPS_HOURLY : "summarised in"
    INCIDENTS ||--o{ INCIDENT_UPDATES : "has"
    MAINTENANCE_WINDOWS }o--o{ MONITORS : covers
    NOTIFICATION_CHANNELS }o--o{ MONITORS : "alerts for"
    NOTIFICATION_CHANNELS ||--o{ ALERT_OUTBOX : delivers
    USERS |o--o{ INVITES : sends
    MONITORS {
        uuid id PK
        varchar name
        text url
        varchar method
        int interval_seconds
        int timeout_ms
        int expected_status
        int failure_threshold
        boolean is_active
        boolean is_public
        enum status
        int consecutive_failures
        int degraded_threshold_ms
        int consecutive_slow
        float slo_target
        varchar slo_alert_level
        timestamptz next_check_at
        timestamptz last_checked_at
        int last_response_time_ms
        varchar type
        varchar group_name
        varchar keyword
        varchar json_path
        varchar json_expected
        varchar dns_record_type
        varchar dns_expected
        int tls_min_days
        timestamptz cert_expires_at
        varchar heartbeat_token
        timestamptz last_heartbeat_at
    }
    CHECK_RESULTS {
        bigint id PK
        uuid monitor_id FK
        timestamptz checked_at
        boolean is_up
        int status_code
        int response_time_ms
        text error
    }
    INCIDENTS {
        uuid id PK
        uuid monitor_id FK
        timestamptz started_at
        timestamptz resolved_at
        text cause
    }
    INCIDENT_UPDATES {
        uuid id PK
        uuid incident_id FK
        varchar status
        varchar message
        timestamptz created_at
    }
    MAINTENANCE_WINDOWS {
        uuid id PK
        varchar title
        timestamptz starts_at
        timestamptz ends_at
    }
    NOTIFICATION_CHANNELS {
        uuid id PK
        varchar name
        varchar type
        text target
        varchar signing_secret
        text_array events
    }
    ALERT_OUTBOX {
        bigint id PK
        uuid channel_id FK
        jsonb event
        int attempts
        timestamptz next_attempt_at
        timestamptz delivered_at
        timestamptz failed_at
        int status_code
        text last_error
    }
    CHECK_ROLLUPS_HOURLY {
        uuid monitor_id PK
        timestamptz hour PK
        int checks
        int up_checks
        bigint latency_sum_ms
        int latency_count
        int_array latency_histogram
    }
    USERS {
        uuid id PK
        varchar email UK
        varchar name
        text password_hash "scrypt"
        varchar role "VIEWER, EDITOR or OWNER"
        timestamptz last_login_at
    }
    INVITES {
        uuid id PK
        varchar email
        varchar role
        varchar token_hash UK "SHA-256 of the link token"
        uuid invited_by_id FK
        timestamptz expires_at
        timestamptz accepted_at
    }
    AUDIT_EVENTS {
        bigint id PK
        timestamptz at
        uuid actor_id
        varchar actor_name
        varchar action
        varchar target_id
        varchar target_name
        varchar detail
    }
```

Indexes:
- `monitors (next_check_at) WHERE is_active` serves the scheduler's due-monitor query.
- `check_results (monitor_id, checked_at)` serves every stats query.
- The primary key `check_rollups_hourly (monitor_id, hour)` serves the 30- and 90-day stats and the status page's daily bars.
- `UNIQUE incidents (monitor_id) WHERE resolved_at IS NULL` allows at most one open incident per monitor.
- `incidents (started_at)` serves the public incident history's keyset pages, and `incident_updates (incident_id, created_at)` each incident's timeline.
- Maintenance windows link to monitors through the join table `maintenance_window_monitors`; a CHECK keeps `ends_at` after `starts_at`.
- Channels link to monitors through `monitor_channels`. The partial index `alert_outbox (next_attempt_at) WHERE delivered_at IS NULL AND failed_at IS NULL` keeps the dispatcher's query small however much history piles up; finished rows are purged after 7 days.

## Testing

348 automated tests, run by [GitHub Actions](.github/workflows/ci.yml) on every push. Wherever correctness depends on the database (locking, transactions, SQL), the tests run against a real PostgreSQL, not mocks. The integration test database is rebuilt from the migrations on every run.

| Suite | Tests | What it proves |
|---|---|---|
| Unit (`npm test`) | 203 | The incident and DEGRADED state machine; live event parsing and throttling (RxJS marble tests); SLO error budgets, burn rates and alert levels; histogram percentiles; the overall status with maintenance; badge rendering and escaping; every check type (text, JSON paths, TCP, DNS with a fake resolver, TLS against a local self-signed server, heartbeat deadlines) and per-type validation; the demo catalog; scrypt password hashing and role ordering; private-address blocking for checks, redirects and webhooks; the HTTP checker against a local server (timeouts, refused connections, redirects, expected status); the scheduler's concurrency limit, backlog draining, slow-endpoint isolation and clean shutdown; the `APP_ROLE` switch and the worker's route filter; alert formats for Slack, Discord, Teams, plain webhooks and email, including SLO and slow-response alerts; webhook signatures (valid, tampered, expired); the outbox retry schedule; channel target validation and masking; alert delivery with retries, timeouts and no redirects; request validation; overall status. |
| Job claiming | 5 | Eight concurrent claimers over 200 due monitors never receive the same monitor. Paused and not-yet-due monitors are skipped. The next check is scheduled from the due time, and a monitor far behind skips ahead instead of catching up. |
| Check recording | 9 | TCP and heartbeat monitors recorded end to end. Slow successful checks make a monitor DEGRADED without an incident or an alert. A check, its status change and its incident are written together. Ten failing checks that finish at once open exactly one incident, and recovery resolves it. One alert is queued when the incident opens and one when it resolves, slow and normal-again alerts reach only channels that asked for them, none are queued without a channel, and an unreachable receiver never affects the recorded check. |
| Alert outbox | 8 | A rolled-back transaction leaves no alert. Delivery happens once, a 503 is retried with backoff and the same delivery ID, a 404 gives up at once and six 503s give up for good. Two dispatchers deliver 20 alerts exactly once each, an expired lease is retried, finished rows are purged, and deleting a channel removes its queue. |
| Stats SQL | 17 | Exact uptime, average, p50, p95 and p99 for known data, time buckets, nulls rather than zeros when there is no data, and the status page's privacy rules. 30- and 90-day stats from roll-ups match the raw numbers, and the status page gets exactly 90 UTC days per monitor. Services come back ordered by group, and the incident history pages by keyset without causes or private monitors. |
| Maintenance windows | 8 | A window stops checks and sets MAINTENANCE, a monitor with an open incident returns as DOWN, scheduled windows and paused monitors are left alone, the list exposes only monitor names, bad dates and unknown monitors are refused, and the status page shows only public monitors' windows. |
| Accounts and roles | 10 | Reads stay public; changes need a login. The owner is created from `ADMIN_PASSWORD` and restored if it was demoted or its password lost. Login works by email or, for that owner, by password alone. Tampered, malformed and 12-hour-old tokens are refused, a removed user or a changed password ends sessions at once, viewers get 403 on changes, and ten failures lock one account without locking others. |
| Team and invites | 5 | An invite creates exactly the invited role once; three simultaneous acceptances of one link create one account. Invites for existing accounts, from non-owners or with unknown roles are refused, and revoked links stop working. Role changes apply to the existing token at once, and the last owner can be neither demoted nor removed. |
| Audit log | 4 | Create, pause, resume, edit and delete are recorded in order, with names, including a deleted monitor's. Failed or refused changes record nothing, and invite tokens and passwords never appear. The log is for the team only and pages newest first. |
| Demo seed | 1 | The catalog is added to an older database by name, without duplicating or touching existing monitors, and exactly one upcoming maintenance window is kept. |
| SLOs | 6 | Known histories give the exact error budget, burn rate per window and alert level (page, ticket or none). The alert job pages once, sends the all-clear when the burn stops, and clears the level when the SLO is removed. |
| Roll-ups and retention | 4 | Hourly sums and histograms are exact, a second run changes nothing, raw checks survive until their hour is rolled up and then go after 7 days, and roll-ups go after 100 days. |
| HTTP end to end | 34 | The whole app over HTTP: embeddable SVG badges for public monitors only, health, request IDs, creating each check type and rejecting bad settings per type, heartbeat pings, incident updates and maintenance windows over HTTP, validation messages, 400 and 404 handling, pause and resume, "check now", notification channels (targets and signing secrets never returned, the secret shown once, test alerts, email refused without an API key), the status page never leaking URLs, cascade delete, Prometheus metrics without names or URLs, and the OpenAPI document. |
| Live events | 6 | A committed check event reaches listeners and a rolled-back one never does, a real check publishes its status change, and a browser-style client reads the event stream over HTTP. Only the configured site origin may open the stream from another host. |
| Rate limits and headers | 3 | A client over the limit gets 429 while other clients are unaffected, the health check is never limited, and security headers are sent. |
| Browser (Playwright) | 25 | In Chromium at desktop and phone sizes, against the Docker stack: an owner inviting an editor who joins in a separate session, creates a monitor, sees the team read-only and appears in the audit log, the header going Live over the event stream, a status change arriving as a toast without a reload, filters kept in the URL, the dark theme surviving a reload, the read-only dashboard, detail page and chart, the error budget card and the p50/p95/p99 lines, the 90-day range and a badge that loads, the status page's privacy and its 90 daily segments, a wrong password, an admin creating, opening and deleting a monitor, a heartbeat monitor that turns UP when its ping URL is called, status-page groups and incident history, scheduling and cancelling maintenance, an incident update that visitors see, and a webhook channel created (secret shown once), tested, linked to a monitor and removed. |

```bash
docker compose up -d db                   # PostgreSQL on localhost:5433
cd api && npm test                        # unit tests
cd api && npm run test:e2e                # integration tests, in a separate pulseboard_test database
cd api && npm run lint && cd ../web && npm run lint
docker compose up -d --build && cd web && npx playwright install chromium && E2E_ADMIN_PASSWORD=<yours> npm run test:e2e
```

## API

All routes are under `/api`. Full interactive docs are at `/api/docs`, and the OpenAPI JSON is at `/api/docs-json`.

| Method | Endpoint | Description |
|---|---|---|
| GET | `/health` | Liveness and database check |
| GET | `/metrics` | Prometheus metrics (text format) |
| GET | `/events` | Server-Sent Events: `check` when a monitor is checked (with `previousStatus` when its status changed), `ping` every 20 s |
| GET | `/auth` | Whether changes need a login |
| POST | `/auth/login` | Exchange an email and password for a token valid for 12 hours |
| GET | `/auth/me` | The logged-in user and their role |
| GET | `/users` | The team (Viewer) |
| PATCH | `/users/:id` | Change someone's role (Owner) |
| DELETE | `/users/:id` | Remove someone; their sessions end at once (Owner) |
| GET or POST | `/invites` | Pending invites, or create one; the response carries the link's token once (Owner) |
| DELETE | `/invites/:id` | Revoke an invite (Owner) |
| GET | `/invites/:token` | What an invite link offers |
| POST | `/invites/:token/accept` | Create the account and log it in |
| GET | `/audit?limit=&before=` | Who changed what, newest first (Viewer) |
| GET | `/monitors` | All monitors with 24h uptime and their last 30 checks |
| POST | `/monitors` | Create a monitor |
| GET | `/monitors/:id` | Get one monitor |
| PATCH | `/monitors/:id` | Update a monitor; `isActive` pauses or resumes it |
| DELETE | `/monitors/:id` | Delete a monitor with its history |
| POST | `/monitors/:id/check` | Run a check now |
| GET | `/monitors/:id/heartbeat` | A heartbeat monitor's ping path (Editor) |
| GET or POST | `/heartbeat/:token` | Ping from a job: records a heartbeat, no login needed |
| GET | `/monitors/:id/stats?range=1h\|24h\|7d\|30d\|90d` | Uptime %, average, p50, p95 and p99 latency, time series |
| GET | `/monitors/:id/slo` | Error budget over 30 days, burn rates over 5 m, 30 m, 1 h and 6 h, and the alert level |
| GET | `/monitors/:id/checks?limit=50` | Recent check results |
| GET | `/monitors/:id/incidents` | Incident history with durations and update timelines |
| POST | `/incidents/:id/updates` | Post a public update (`INVESTIGATING`, `IDENTIFIED`, `MONITORING` or `RESOLVED`) |
| DELETE | `/incidents/:id/updates/:updateId` | Delete an update |
| GET | `/channels` | Notification channels with a target hint and how many monitors use each (admin only) |
| POST | `/channels` | Add a channel: `slack`, `discord`, `teams`, `webhook` or `email`, and which events it gets |
| DELETE | `/channels/:id` | Delete a channel and its pending alerts |
| POST | `/channels/:id/test` | Send a test alert through a channel and report the delivery |
| GET | `/maintenance` | Current, upcoming and recently ended maintenance windows |
| POST | `/maintenance` | Schedule a window for one or more monitors (up to 30 days) |
| DELETE | `/maintenance/:id` | End, cancel or delete a window |
| GET | `/status` | Public status page data: overall status, services by group with 90 days of daily uptime, and maintenance |
| GET | `/status/incidents?limit=25&before=` | Public incident history, newest first, in keyset pages |
| GET | `/badges/:id/status.svg` | SVG status badge for a public monitor |
| GET | `/badges/:id/uptime.svg?range=30d` | SVG uptime badge over any stats range |

Example:

```bash
curl -X POST http://localhost:8080/api/channels \
  -H 'content-type: application/json' \
  -d '{"name":"#oncall","type":"slack","target":"https://hooks.slack.com/services/...",
       "events":["incident","slo"]}'
# → { "id": "<channel id>", ... }

curl -X POST http://localhost:8080/api/monitors \
  -H 'content-type: application/json' \
  -d '{"name":"My API","url":"https://example.com/health","intervalSeconds":30,
       "channelIds":["<channel id>"]}'
```

When `ADMIN_PASSWORD` is set, every request that changes data needs `Authorization: Bearer <token>` from `POST /api/auth/login` (`{"email": "…", "password": "…"}`), from an account whose role allows it.

`target` is write-only. A `webhook` channel's response includes `signingSecret` once; verify deliveries like this:

```js
import { createHmac, timingSafeEqual } from 'node:crypto'

function isFromPulseBoard(secret, rawBody, header) {
  const [, t, v1] = /^t=(\d+),v1=([0-9a-f]{64})$/.exec(header ?? '') ?? []
  if (!t || Math.abs(Date.now() / 1000 - Number(t)) > 300) return false
  const expected = createHmac('sha256', secret).update(`${t}.${rawBody}`).digest()
  return timingSafeEqual(expected, Buffer.from(v1, 'hex'))
}
```

## Local development

```bash
cp .env.example .env
docker compose up -d db                        # PostgreSQL only
cd api && npm install && npm run start:dev     # http://localhost:3000/api
cd web && npm install && npm run dev           # http://localhost:5173 (proxies /api)
docker compose down -v                         # reset the database
```

The dev servers and the full Docker stack can run at the same time: in Docker the API is reached only through nginx on 8080, so port 3000 stays free. Tests are described in [Testing](#testing).

### Environment variables

| Variable | Default | Description |
|---|---|---|
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` | `pulse` / `pulse` / `pulseboard` | Database credentials |
| `POSTGRES_PORT` | `5433` | Host port for PostgreSQL (5433 avoids clashing with a local Postgres on 5432) |
| `DATABASE_URL` | `postgres://pulse:pulse@localhost:5433/pulseboard` | Used by the API in local development; Compose overrides it with the `db` host |
| `PORT` | `3000` | API port. In Docker the API is not published on the host; it is reached through nginx at `/api` |
| `DEMO_MODE` | `true` | Seeds demo monitors and enables the `/api/demo/*` endpoints |
| `APP_ROLE` | `all` | `api` serves HTTP only, `worker` runs checks, alerts and the other background jobs, `all` does both. Compose runs one `api` and one `worker` |
| `RATE_LIMIT_PER_MINUTE` | `600` | API requests allowed per client IP per minute; over it, 429. The health check is exempt |
| `WEB_PORT` | `8080` | Host port for the Docker stack (nginx) |
| `ADMIN_PASSWORD` | unset | Turns accounts on: changes need a login, reads stay public. It is also the password of the `ADMIN_EMAIL` owner, restored at every start-up. Unset means anyone can make changes |
| `ADMIN_EMAIL` | `admin@pulseboard.local` | The owner account created from `ADMIN_PASSWORD` |
| `BLOCK_PRIVATE_URLS` | `false` | `true` refuses monitor and webhook URLs that resolve to private, loopback or link-local addresses. Turn it on for any public deployment |
| `EVENTS_ALLOWED_ORIGIN` | unset | A site origin allowed to open `/api/events` from another host, for proxies that buffer streams (the Render setup) |
| `STATUS_ALLOWED_ORIGINS` | unset | Comma-separated site origins allowed to read `GET /api/status` from the browser (e.g. a portfolio's status line). Nothing else is opened |
| `PUBLIC_URL` | unset | Where PulseBoard is served, e.g. `https://status.example.com`. Alerts then link to the monitor's page |
| `RESEND_API_KEY` | unset | Turns on email channels, sent through [Resend](https://resend.com) |
| `ALERT_EMAIL_FROM` | `PulseBoard <onboarding@resend.dev>` | Sender for alert emails. Resend's test sender delivers only to your own Resend account's address; use a verified domain to email anyone |

## Deploying

PulseBoard deploys for free on [Render](https://render.com) (API and web app) with [Neon](https://neon.com) (PostgreSQL), from the [`render.yaml`](render.yaml) Blueprint.

1. **Database.** Create a Neon project in the region closest to your Render region (the Blueprint uses Singapore). Copy the **direct** connection string, not the pooled one, and change `sslmode=require` to `sslmode=verify-full`.
2. **Blueprint.** In Render, choose **New > Blueprint**, connect this repository and apply it. Render asks for two secrets:
   - `DATABASE_URL`: the Neon connection string.
   - `ADMIN_PASSWORD`: a long random password, for example from `openssl rand -base64 24`.
3. **Addresses.** Render may add a suffix to the service names. Put the API's real URL in the `/api/*` rewrite, `VITE_EVENTS_URL` and the CSP's `connect-src`, and the site's URL in `EVENTS_ALLOWED_ORIGIN`, all in `render.yaml`; then push.
4. **Open the static site's URL.** The demo monitors appear within a minute. **Log in** as `admin@pulseboard.local` (or your `ADMIN_EMAIL`) with `ADMIN_PASSWORD`, then invite your team from **Team**.

The Blueprint turns on what a public instance needs: the admin password, `BLOCK_PRIVATE_URLS=true`, and deploys that wait for CI to pass (`autoDeployTrigger: checksPass`). The React app is a static site; Render proxies `/api/*` to the API, so the browser calls a relative `/api` path. The one exception is the live event stream: Render's rewrite buffers streamed responses, so the page opens `/api/events` on the API's own URL, and the API allows exactly that origin on exactly that route. Without it the page still works, polling every 10 s.

**Free-tier behaviour.** Render's free API sleeps after 15 minutes without visitors and takes about a minute to wake up, and the app tells visitors so while they wait. Checks run only while it is awake, so the history has gaps. An external pinger could keep it awake, but the scheduler queries the database every 5 seconds, so Neon's free compute allowance (100 CU-hours a month) would run out after about two weeks. A paid instance, or a database without a compute-hour limit, removes both limits.

## Troubleshooting

**A monitor shows `UNABLE_TO_GET_ISSUER_CERT_LOCALLY` in Docker but the site works in your browser.** Your network probably inspects TLS (Zscaler, Netskope and similar), so sites are re-signed by a company certificate that your computer trusts and the container does not. PulseBoard is right to refuse it. To trust that certificate inside the containers that make checks:

1. Export your company's root certificate as PEM to `certs/corporate-ca.pem`. On macOS: `security find-certificate -c "<certificate name>" -p /Library/Keychains/System.keychain > certs/corporate-ca.pem`.
2. Create `docker-compose.override.yml` (Compose loads it automatically):

   ```yaml
   services:
     api: &trust-ca   # "Check now" runs here
       environment:
         NODE_EXTRA_CA_CERTS: /certs/corporate-ca.pem
       volumes:
         - ./certs:/certs:ro
     worker: *trust-ca  # scheduled checks run here
   ```

3. Run `docker compose up -d`. Both files are git-ignored, so they stay on your machine.

**A port is already in use.** Set `WEB_PORT` (default 8080) or `POSTGRES_PORT` (default 5433) in `.env`.

## Project structure

```
PulseBoard/
├── .github/workflows/      CI: lint, tests, Docker build, smoke and browser tests
├── docker-compose.yml      db, api, worker and web, with health checks
├── render.yaml             free deployment on Render (with Neon for PostgreSQL)
├── bench/                  benchmark.sh: load a running stack with thousands of monitors
├── docs/                   screenshots, benchmark results, adr/ (architecture decision records)
├── api/                    NestJS: REST API and check scheduler
│   ├── Dockerfile          multi-stage, runs as a non-root user
│   ├── src/
│   │   ├── main.ts         bootstrap; app.setup.ts holds the shared HTTP setup
│   │   ├── migrations/     versioned schema changes, run at start-up
│   │   ├── common/         request IDs and access logs
│   │   ├── metrics/        Prometheus registry and /api/metrics
│   │   ├── events/         LISTEN/NOTIFY listener and the /api/events stream
│   │   ├── auth/           scrypt passwords, signed tokens, the role guard on every route
│   │   ├── users/          accounts, roles, invites and the last-owner rule
│   │   ├── audit/          @Audit decorator, interceptor and /api/audit
│   │   ├── monitors/       entity, DTOs, CRUD, job claiming
│   │   ├── checks/         checker, scheduler, incident state machine, SSRF guard, retention
│   │   │   └── probes/     one class per check type: HTTP, TCP, DNS, TLS, heartbeat
│   │   ├── alerts/         message formats, signed delivery, transactional outbox and dispatcher
│   │   ├── channels/       notification channels and their test endpoint
│   │   ├── incidents/      incidents and their public updates
│   │   ├── maintenance/    maintenance windows and the status sync job
│   │   ├── stats/          SQL analytics, hourly roll-ups, status page and badges
│   │   ├── demo/           demo endpoints and seed data
│   │   └── health/
│   └── test/               integration and HTTP end-to-end tests (PostgreSQL)
└── web/                    React SPA
    ├── Dockerfile          builds the app, serves it with nginx
    ├── nginx.conf          SPA fallback, asset caching, security headers, /api proxy
    ├── e2e/                Playwright browser tests
    └── src/
        ├── api/            typed client and TanStack Query hooks
        ├── components/     StatusBadge, UptimeBar, LatencyChart, ...
        └── pages/          Dashboard, MonitorDetail, Maintenance, Channels, Team, Audit, Invite, Status, StatusHistory
```

## Trade-offs and next steps

These choices were deliberate, to keep the first version small:

- **Events say what changed, not the new data.** A browser refetches after an event, so each event costs one request per open tab; that keeps one source of truth and is still far less than polling, and the throttle caps it during bursts.
- **Missed events are not replayed.** `NOTIFY` is fire and forget, so events sent while a browser or an API process was disconnected are gone. The page refetches whenever the stream connects, and polls once a minute while live, which also catches changes no check announces (a pause, or an edit in another tab).
- **Invite links are not emailed.** The owner copies the link and sends it; there is no password reset by email either. Both could reuse the email channel's sender.
- **Roles cover the whole instance,** not individual monitors or groups.
- **The audit entry follows the change, outside its transaction.** A crash between the two would lose the entry; a compliance-grade log would write it in the same transaction.
- **Login lockout is per account and per replica.** Failures are counted in memory, so each API replica counts on its own; the per-client rate limit still applies.
- **Raw checks are kept for 7 days; hourly roll-ups for 100.** Beyond that, `check_results` partitioned by month would make retention a `DROP PARTITION` instead of a `DELETE`.
- **The SLO counts checks, not time.** A 99.9 % target allows 0.1 % of checks to fail. That is the usual definition for request-based SLOs; for a monitor whose interval changes it differs slightly from a time-based one. The 30-day budget comes from the hourly roll-ups, so it trails the latest checks by up to 10 minutes; the burn rates use raw checks and are live.
- **A check lost mid-flight delays that monitor by one interval.** Claiming moves `next_check_at` forward before the check runs, so if the process dies during a check (a redeploy, an instance swap), the monitor waits for its next turn instead of being retried at once. That keeps a monitor from being checked twice; a lease that expires would retry sooner.
- **Long-range percentiles are estimates.** They are interpolated from 24 histogram buckets: within 1–2 % once a window holds a hundred or more checks, but about 10 % off with only a dozen, when p95 rests on one or two samples. p99 needs even more samples to settle.
- **Status page days are UTC days** and lag the live status by up to 10 minutes, the roll-up interval. The banner and each service's status are live.
- **The SSRF guard checks addresses before connecting.** A DNS server that answers differently a moment later (DNS rebinding) could get past it; pinning the checked address in the HTTP client would close that gap. Off by default, because self-hosters often monitor services on their own network.
- **Alerts are at least once, not exactly once.** A replica that dies after the receiver answered but before marking the row delivered sends it again when the lease expires. The stable `x-pulseboard-delivery` ID lets receivers drop the duplicate.
- **Channels can be added and deleted, not edited,** and a signing secret cannot be rotated in place: delete the channel and add it again.
- **DNS checks skip the private-address rule.** They make no connection to the answer, so there is nothing to protect; the record itself is only compared.
- **Maintenance status follows within 15 s.** Checks stop exactly at a window's start, because the scheduler's query excludes it; the MAINTENANCE badge comes from a sync job that runs every 15 s. Deleting a window removes it from history too.
- **Incident history pages by start time in milliseconds.** PostgreSQL keeps microseconds, so two incidents that started within the same millisecond could straddle a page boundary and one be skipped; an `(started_at, id)` cursor would close that.
- **Heartbeat tokens cannot be rotated yet.** Deleting and recreating the monitor issues a new one.
- **The target field is still called `url`** for every type, even `host:port` for TCP, so v1 clients keep working.
- **"Check now" runs in the API process,** not on a worker. It is one check on demand, and routing it through the database to a worker would only add latency.

**Roadmap:**
- Invite and password-reset emails through the email channel
- Single sign-on (OIDC) for teams
- `check_results` partitioned by month

## License

MIT
