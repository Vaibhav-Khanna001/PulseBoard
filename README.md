<div align="center">

# PulseBoard

**Self-hosted uptime monitoring and public status pages that start with one `docker compose up`.**

<p>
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
  <a href="#architecture">Architecture</a> ·
  <a href="#engineering-highlights">Engineering highlights</a> ·
  <a href="#api">API</a> ·
  <a href="TESTING.md">Testing</a> ·
  <a href="#implementation-plan">Build log</a>
</p>

</div>

PulseBoard checks your websites and APIs on a schedule and records their response times. It detects outages automatically and publishes a status page you can share with your customers.

<!-- After Phase 6, replace this comment with: ![PulseBoard dashboard](docs/dashboard.png) -->

## The problem

Small teams usually learn that their site is down from a customer. Hosted monitoring and status-page products solve this, but they charge per monitor or per seat, and your service health then depends on someone else's product. PulseBoard is a small, self-hosted alternative: one command starts the monitor, the dashboard and the public status page.

## Features

- **HTTP monitors:** GET or HEAD requests. Each monitor has its own interval (10 s to 1 h), timeout and expected status code.
- **Automatic incidents:** a monitor goes DOWN only after N failures in a row, so a single blip does not raise an alarm. The incident closes by itself when the endpoint recovers.
- **Analytics:** uptime %, average and p95 latency, and latency over the last hour, day or week.
- **Public status page** at `/status`: an overall health banner and an uptime bar per service. It never exposes internal URLs.
- **Monitor controls:** pause, resume and "check now" for every monitor.
- **Demo mode:** seeds real services plus simulated flaky and failing ones, so the dashboard shows activity within seconds.
- **API docs:** generated with Swagger at `/api/docs`.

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

## Architecture

```mermaid
flowchart LR
    B[Browser] -->|"http :8080"| W[web: Nginx + React SPA]
    W -->|"/api/* reverse proxy"| API
    subgraph apisvc [api container: NestJS]
        API[REST controllers]
        SCH[Scheduler: tick every 5 s]
        CHK[Checker: fetch with timeout]
    end
    API --> DB[(PostgreSQL 16)]
    SCH -->|"claim due monitors: FOR UPDATE SKIP LOCKED"| DB
    SCH --> CHK
    CHK -->|"GET / HEAD"| EXT[Monitored endpoints]
    CHK -->|"check result, status, incident"| DB
```

The REST API and the scheduler run in the same NestJS process. The scheduler keeps no timer per monitor. Every 5 seconds it asks PostgreSQL which monitors are due and claims them. The schedule lives in the database, so it survives restarts, and several API replicas can run side by side.

### Engineering highlights

| Decision | Why it matters |
|---|---|
| **Job claiming with `FOR UPDATE SKIP LOCKED`** | One SQL statement picks the due monitors and moves their `next_check_at` forward. Each replica skips rows that another replica has locked. The app can scale out without Redis or a queue, and no monitor is checked twice. |
| **Flap-resistant incident state machine** | Status changes are computed by a pure, unit-tested function. A monitor has to fail `failure_threshold` times in a row before it goes DOWN. |
| **Invariants enforced by the database** | A unique partial index (`WHERE resolved_at IS NULL`) makes two open incidents for the same monitor impossible. Each check result, status change and incident is written in one transaction while the monitor row is locked. |
| **No locks held during network calls** | The HTTP check runs first. The short transaction that records it starts only after the check finishes, so a slow endpoint never holds a database lock. |
| **Analytics in SQL** | The SQL queries compute the stats instead of JavaScript: p95 with `percentile_cont`, uptime with `count(*) FILTER (...)`, time buckets with `date_bin`, and the last N checks per monitor with a `LATERAL` join. A `(monitor_id, checked_at)` index backs all of them. |
| **Isolated, bounded checks** | Each check has its own timeout (`AbortSignal.timeout`), and checks run under `Promise.allSettled`, so one slow or dead endpoint never stalls the others. |
| **Production-shaped containers** | Multi-stage images and a non-root API user. Nginx serves the SPA and reverse-proxies `/api`, so the app is same-origin and needs no CORS. Health checks and `depends_on: service_healthy` control start-up order. |
| **Safe public surface** | `/status` returns only the monitors marked public, and never their URLs. |

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 19, TypeScript, Vite 8, TanStack Query, React Router, Recharts, Tailwind CSS |
| Backend | NestJS 12 (ESM), TypeORM, @nestjs/schedule, class-validator, Swagger, Vitest |
| Database | PostgreSQL 16 |
| Infrastructure | Docker, Docker Compose, Nginx |

## Data model

```mermaid
erDiagram
    MONITORS ||--o{ CHECK_RESULTS : records
    MONITORS ||--o{ INCIDENTS : opens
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
        timestamptz next_check_at
        timestamptz last_checked_at
        int last_response_time_ms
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
```

Indexes:
- `monitors (next_check_at) WHERE is_active` serves the scheduler's due-monitor query.
- `check_results (monitor_id, checked_at)` serves every stats query.
- `UNIQUE incidents (monitor_id) WHERE resolved_at IS NULL` allows at most one open incident per monitor.

## API

All routes are under `/api`. Full interactive docs are at `/api/docs`.

| Method | Endpoint | Description |
|---|---|---|
| GET | `/health` | Liveness and database check |
| GET | `/monitors` | All monitors with 24h uptime and their last 30 checks |
| POST | `/monitors` | Create a monitor |
| GET | `/monitors/:id` | Get one monitor |
| PATCH | `/monitors/:id` | Update a monitor; `isActive` pauses or resumes it |
| DELETE | `/monitors/:id` | Delete a monitor with its history |
| POST | `/monitors/:id/check` | Run a check now |
| GET | `/monitors/:id/stats?range=1h\|24h\|7d` | Uptime %, average and p95 latency, time series |
| GET | `/monitors/:id/checks?limit=50` | Recent check results |
| GET | `/monitors/:id/incidents` | Incident history with durations |
| GET | `/status` | Public status page data |

Example:

```bash
curl -X POST http://localhost:8080/api/monitors \
  -H 'content-type: application/json' \
  -d '{"name":"My API","url":"https://example.com/health","intervalSeconds":30}'
```

## Local development

```bash
cp .env.example .env
docker compose up -d db                        # PostgreSQL only
cd api && npm install && npm run start:dev     # http://localhost:3000/api
cd web && npm install && npm run dev           # http://localhost:5173 (proxies /api)
cd api && npm test                             # unit tests
docker compose down -v                         # reset the database
```

[TESTING.md](TESTING.md) lists the test cases for every build phase, with how to run each one and the expected results.

### Environment variables

| Variable | Default | Description |
|---|---|---|
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` | `pulse` / `pulse` / `pulseboard` | Database credentials |
| `POSTGRES_PORT` | `5433` | Host port for PostgreSQL (5433 avoids clashing with a local Postgres on 5432) |
| `DATABASE_URL` | `postgres://pulse:pulse@localhost:5433/pulseboard` | Used by the API in local development; Compose overrides it with the `db` host |
| `PORT` | `3000` | API port |
| `DB_SYNC` | `true` | Sync the schema from the entities (development) |
| `DEMO_MODE` | `true` | Seeds demo monitors and enables the `/api/demo/*` endpoints |

## Project structure

```
PulseBoard/
├── docker-compose.yml
├── api/                    NestJS: REST API and check scheduler
│   └── src/
│       ├── monitors/       entity, DTOs, CRUD, job claiming
│       ├── checks/         checker, scheduler, incident state machine
│       ├── incidents/
│       ├── stats/          SQL analytics and the public status endpoint
│       ├── demo/           demo endpoints and seed data
│       └── health/
└── web/                    React SPA, served by Nginx in production
    └── src/
        ├── api/            typed client and TanStack Query hooks
        ├── components/     StatusBadge, UptimeBar, LatencyChart, ...
        └── pages/          Dashboard, MonitorDetail, Status
```

## Implementation plan

Built in a 2-hour timebox. Each phase ends with a working, committed state.

| Phase | Goal | Time | Clock |
|---|---|---|---|
| 0 | Scaffold: API, web app and PostgreSQL in Docker | 10 min | 0:10 |
| 1 | Schema and monitor CRUD with validation | 20 min | 0:30 |
| 2 | Check engine: scheduler, checker, incidents, demo data | 25 min | 0:55 |
| 3 | Analytics and public status APIs, Swagger | 15 min | 1:10 |
| 4 | React dashboard, detail page and status page | 30 min | 1:40 |
| 5 | Dockerize the full stack | 10 min | 1:50 |
| 6 | Verify from a clean clone, screenshots, polish | 10 min | 2:00 |

### Phase 0: Scaffold
*Goal: empty but running apps and a database.*
- [x] Git repo, `.gitignore`, `.env.example`, MIT `LICENSE`
- [x] NestJS app in `api/` (strict mode, global `/api` prefix)
- [x] React + TypeScript app in `web/` with Vite
- [x] PostgreSQL 16 in Docker Compose with a health check

### Phase 1: Schema and monitor CRUD
*Goal: monitors can be created and managed through a validated REST API.*
- [ ] TypeORM with snake_case naming and config from the environment
- [ ] `monitors`, `check_results` and `incidents` tables with their indexes
- [ ] Validated DTOs, CRUD endpoints, pause and resume
- [ ] `GET /api/health` checks the database

### Phase 2: Check engine
*Goal: monitors are checked on schedule, and incidents open and close by themselves.*
- [ ] HTTP checker with a timeout for each check
- [ ] Incident state machine as a pure function, with unit tests
- [ ] Scheduler that claims due monitors with `FOR UPDATE SKIP LOCKED` and checks them concurrently
- [ ] Check result, status change and incident written in one transaction
- [ ] "Check now" endpoint
- [ ] Demo mode: flaky and failing endpoints, plus seeded monitors

### Phase 3: Analytics and status APIs
*Goal: the numbers behind every screen.*
- [ ] Uptime %, average and p95 latency, and a time-bucketed series for 1h, 24h and 7d
- [ ] Monitor list with 24h uptime and the last 30 checks, without N+1 queries
- [ ] Public `/api/status` endpoint
- [ ] Swagger at `/api/docs`

### Phase 4: React UI
*Goal: a dashboard that updates itself and a page you can share.*
- [ ] Typed API client and TanStack Query hooks with polling
- [ ] Dashboard: summary counts, monitor cards with uptime bars, add-monitor form
- [ ] Monitor detail: stat tiles, latency chart, incidents, recent checks, actions
- [ ] Public status page with an overall banner and per-service uptime bars

### Phase 5: Docker
*Goal: the whole stack starts with one command.*
- [ ] Multi-stage Dockerfiles for `api` and `web`
- [ ] Nginx with an SPA fallback and an `/api` reverse proxy
- [ ] Compose with health checks and start-up ordering

### Phase 6: Polish
*Goal: anyone can clone the repo and see it working.*
- [ ] Verify from a clean clone
- [ ] Screenshots in `docs/`
- [ ] Remove scaffold leftovers

## Trade-offs and next steps

These choices were deliberate given the timebox:

- **Polling, not push.** The UI refreshes every 10 s through TanStack Query, which is simple and cache-friendly. Server-Sent Events are the next step.
- **Schema sync instead of migrations.** TypeORM `synchronize` kept the build within the timebox. Production would run versioned migrations with `DB_SYNC=false`.
- **No authentication.** PulseBoard assumes a single team self-hosting it on a private network. JWT auth on write routes is planned, and `/status` stays public.
- **Check history grows without limit.** That is fine for a demo. Production would roll up old checks or partition `check_results` by month.
- **SSRF.** The server fetches URLs that users supply. A multi-tenant deployment would have to block private and loopback addresses. Demo mode needs `localhost`, so it allows them.
- **Scheduler in the API process.** This is fine at this scale. Claiming already happens in SQL, so moving it to a separate worker is a deployment change, not a rewrite.

**Roadmap:**
- Slack/Discord webhook alerts
- Proving horizontal scaling with `--scale api=3`
- Migrations
- GitHub Actions CI
- Live updates over SSE
- Data retention
- SSRF guard
- Authentication

## License

MIT
