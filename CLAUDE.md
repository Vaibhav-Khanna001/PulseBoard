# CLAUDE.md: PulseBoard

These are build instructions for Claude Code. Read the whole file before writing code. README.md holds the public version of the same plan.

When the user says "Phase N", do only Phase N. Commit after every numbered step (see "Git workflow"), run the phase's "Done when" checks and the matching section of TESTING.md, then stop and report.

## Git workflow

- **Commit after every numbered step of every phase.** The history should read as a build log: someone scrolling `git log` sees each step that was accomplished, in order.
- Use Conventional Commits with a scope: `feat(api): ...`, `feat(web): ...`, `build: ...`, `test(api): ...`, `docs: ...`, `chore: ...`. The subject says what the step achieved, in the imperative mood, in 72 characters or fewer.
- Each commit must leave the project building. Never commit `.env`, `node_modules` or `dist`.
- Repo identity (set locally, never globally): `user.name = Vaibhav Khanna`, `user.email = 217721005+Vaibhav-Khanna001@users.noreply.github.com`.
- Remote: `origin = git@college-account:Vaibhav-Khanna001/PulseBoard.git`. The `college-account` SSH host alias selects the right key, so always use it rather than `github.com`. Push at the end of each phase once the GitHub repo exists.
- Naming: the project, folder and GitHub repo are `PulseBoard`. The Compose project, Docker volume, database and npm package names stay lowercase (`pulseboard`, `pulseboard-api`, `pulseboard-web`), because Docker and npm require lowercase.

## What we are building

PulseBoard is a self-hosted uptime monitor with a public status page. Users register HTTP endpoints. A background scheduler checks each endpoint on its own interval and records its latency and status. When an endpoint fails N checks in a row, PulseBoard opens an incident, and it resolves that incident when the endpoint recovers. The React dashboard shows live status, uptime %, p95 latency and incident history. `/status` is a read-only page a team can share with its customers.

## Ground rules

- **Timebox: 2 hours.** Scope is limited to Phases 0–6. Do not start stretch goals until Phase 6 is done.
- A phase is done only when every "Done when" check passes. If a phase overruns by more than 10 minutes, drop the items marked *optional* in that phase. Never skip a later phase to make up time, and never cut Docker (Phase 5).
- Authentication is not in the core scope; we assume a single team self-hosts the app. Auth is a stretch goal.
- Add only the dependencies listed for each phase. If another one seems necessary, explain why before adding it.
- Use TypeScript `strict` in both apps. Do not use `any`; use `unknown` and narrow it.
- Prefer plain, readable code over clever abstractions. This is a portfolio project, and reviewers will read the code.
- Do not enable CORS. The browser always calls a relative `/api` path: Vite proxies it in development and Nginx proxies it in production.

## Stack

| Layer | Choice |
|---|---|
| Frontend | React 19, Vite, TypeScript, TanStack Query v5, React Router v7 (`react-router`), Recharts, Tailwind CSS v4 |
| Backend | NestJS 12 (ESM), TypeORM, `@nestjs/schedule`, `@nestjs/config`, class-validator, `@nestjs/swagger`; Vitest for tests, oxlint for lint |
| Database | PostgreSQL 16 (needs 14+ for `date_bin`) |
| Runtime | Node 22 LTS in Docker; Node 20.19+ works locally (native `fetch` and `AbortSignal.timeout`) |
| Infra | Docker Compose with three services: `db`, `api`, and `web` (Nginx serves the SPA and proxies `/api`) |

## Repo layout

```
PulseBoard/
├── CLAUDE.md  README.md  LICENSE  .env.example  docker-compose.yml
├── api/                          NestJS
│   ├── Dockerfile  .dockerignore
│   └── src/
│       ├── main.ts               /api prefix, ValidationPipe, Swagger, shutdown hooks
│       ├── app.module.ts
│       ├── health/               GET /api/health
│       ├── monitors/             monitor.entity, DTOs, controller, service (CRUD + claimDue)
│       ├── checks/               check-result.entity, checker.service, check-runner.service,
│       │                         scheduler.service, transition.ts, transition.spec.ts
│       ├── incidents/            incident.entity
│       ├── stats/                stats.service (raw SQL), stats.controller, status.controller
│       └── demo/                 demo.controller (/api/demo/*), demo-seed.service
└── web/                          React
    ├── Dockerfile  .dockerignore  nginx.conf
    └── src/
        ├── api/                  client.ts, types.ts, hooks.ts (all server state lives here)
        ├── components/           StatusBadge, UptimeBar, LatencyChart, StatTile, MonitorCard, MonitorForm
        ├── pages/                DashboardPage, MonitorDetailPage, StatusPage
        ├── lib/format.ts         timeAgo, formatMs, formatDuration
        └── App.tsx  main.tsx  index.css
```

## Commands

```bash
cp .env.example .env
docker compose up -d db                  # Postgres only, for local dev
cd api && npm run start:dev              # API at http://localhost:3000/api
cd web && npm run dev                    # UI at http://localhost:5173 (proxies /api to :3000)
cd api && npm test                       # unit tests
docker compose up --build                # full stack at http://localhost:8080
docker compose down -v                   # stop everything and wipe the database
docker compose exec db psql -U pulse -d pulseboard
```

## Environment (`.env.example` at the repo root)

```
POSTGRES_USER=pulse
POSTGRES_PASSWORD=pulse
POSTGRES_DB=pulseboard
POSTGRES_PORT=5433  # host port; 5432 is often taken by another local Postgres
DATABASE_URL=postgres://pulse:pulse@localhost:5433/pulseboard
PORT=3000
DB_SYNC=true      # TypeORM synchronize; a stretch goal replaces it with migrations
DEMO_MODE=true    # enables /api/demo/* and seeds demo monitors into an empty DB
```

The API loads `.env` and `../.env` through `@nestjs/config`. In Docker, Compose overrides `DATABASE_URL` so that it points at the host `db`.

## Data model

Database columns are snake_case (`SnakeNamingStrategy` from `typeorm-naming-strategies`). TypeScript and JSON are camelCase. Every timestamp column is `timestamptz`.

**monitors**

| column | type | notes |
|---|---|---|
| id | uuid PK | |
| name | varchar(100) | |
| url | text | http or https only |
| method | varchar(4) | `GET` or `HEAD`; default `GET` |
| interval_seconds | int | 10–3600; default 60 |
| timeout_ms | int | 1000–30000; default 5000 |
| expected_status | int, nullable | null means any status below 400 counts as up |
| failure_threshold | int | consecutive failures before DOWN; 1–10, default 2 |
| is_active | boolean | false means paused; default true |
| is_public | boolean | shown on /status; default true |
| status | enum | `PENDING` `UP` `DOWN` `PAUSED`; default `PENDING` |
| consecutive_failures | int | default 0 |
| next_check_at | timestamptz | default `now()`; this column is the scheduler's queue |
| last_checked_at | timestamptz, nullable | |
| last_response_time_ms | int, nullable | |
| created_at, updated_at | timestamptz | |

Index: partial index on `(next_check_at) WHERE is_active`, which serves the due-monitor query.

**check_results**: `id bigint PK (bigserial)`, `monitor_id uuid FK ON DELETE CASCADE`, `checked_at timestamptz` (create date), `is_up boolean`, `status_code int null`, `response_time_ms int null`, `error text null`.
Index: `(monitor_id, checked_at)`, which serves every stats query and the LATERAL top-N query.

**incidents**: `id uuid PK`, `monitor_id uuid FK ON DELETE CASCADE`, `started_at timestamptz`, `resolved_at timestamptz null` (null means the incident is ongoing), `cause text`.
Index: **unique partial index** on `(monitor_id) WHERE resolved_at IS NULL`. The database itself guarantees at most one open incident per monitor.

Define the status type once and reuse it everywhere. Avoid TS `enum`:

```ts
export const MONITOR_STATUSES = ['PENDING', 'UP', 'DOWN', 'PAUSED'] as const;
export type MonitorStatus = (typeof MONITOR_STATUSES)[number];
// @Column({ type: 'enum', enum: MONITOR_STATUSES, default: 'PENDING' })
```

## API contract

All routes live under `/api`. Swagger UI is served at `/api/docs`. Use `ParseUUIDPipe` on `:id`, and return 404 through `NotFoundException`.

| Method | Path | Returns |
|---|---|---|
| GET | /health | `{ status: "ok", db: "up" }` after running `SELECT 1` |
| GET | /monitors | monitors plus `uptime24h`, `lastResponseTimeMs` and `recent` (last 30 `isUp` values, oldest first) |
| POST | /monitors | the created monitor (validated DTO) |
| GET | /monitors/:id | one monitor |
| PATCH | /monitors/:id | partial update; `isActive: false` pauses the monitor and `true` resumes it |
| DELETE | /monitors/:id | 204; check results and incidents are deleted by cascade |
| POST | /monitors/:id/check | runs a check immediately and returns the new check result |
| GET | /monitors/:id/stats?range=1h\|24h\|7d | `{ uptimePct, avgMs, p95Ms, totalChecks, series: [{ bucket, avgMs, uptimePct }] }` |
| GET | /monitors/:id/checks?limit=50 | recent checks, newest first; `limit` ≤ 200 |
| GET | /monitors/:id/incidents | incidents, newest first, each with `durationSeconds` |
| GET | /status | `{ overall, updatedAt, monitors: [{ id, name, status, uptime24h, recent }] }` with public monitors only, `recent` = last 60 checks, and **never the URL** |
| GET | /demo/flaky | DEMO_MODE only: 200 about 70% of the time and 500 about 30%, after a random 50–600 ms delay |
| GET | /demo/down | DEMO_MODE only: always 503 |

`overall` is `OPERATIONAL` when no public monitor is DOWN, `MAJOR_OUTAGE` when all of them are DOWN, and `PARTIAL_OUTAGE` otherwise.

Ranges come from a whitelist map. Never interpolate user input into SQL.

| range | window | bucket |
|---|---|---|
| 1h | `1 hour` | `1 minute` |
| 24h | `24 hours` | `15 minutes` |
| 7d | `7 days` | `2 hours` |

---

## Implementation phases

| Phase | Scope | Time | Clock |
|---|---|---|---|
| 0 | Scaffold and Postgres in Docker | 10 min | 0:10 |
| 1 | Schema and monitor CRUD | 20 min | 0:30 |
| 2 | Check engine: scheduler, checker, incidents, demo seed | 25 min | 0:55 |
| 3 | Stats and status APIs, Swagger | 15 min | 1:10 |
| 4 | React UI | 30 min | 1:40 |
| 5 | Dockerize the full stack | 10 min | 1:50 |
| 6 | Polish and verify from a clean clone | 10 min | 2:00 |

### Phase 0: Scaffold (10 min)

1. Run `git init`. Add a root `.gitignore` (`node_modules`, `dist`, `.env`, `coverage`), an MIT `LICENSE` and `.env.example` as shown above, then copy `.env.example` to `.env`.
2. `npx @nestjs/cli@latest new api --package-manager npm --skip-git --strict`
3. `npm create vite@latest web -- --template react-ts`, then run `npm i` in `web/`.
4. Write `docker-compose.yml` with **only** the `db` service (see the Compose snippet below), then run `docker compose up -d db`.
5. In `api/src/main.ts`, call `app.setGlobalPrefix('api')` and `app.enableShutdownHooks()`, and listen on `PORT`.

**Done when:** `docker compose ps` shows db as healthy, the API starts, and the Vite page loads.

### Phase 1: Schema and monitor CRUD (20 min)

Deps (api): `@nestjs/config @nestjs/typeorm typeorm pg typeorm-naming-strategies class-validator class-transformer @nestjs/mapped-types`

1. Add `ConfigModule.forRoot({ isGlobal: true, envFilePath: ['.env', '../.env'] })`.
2. Configure `TypeOrmModule.forRootAsync` with `url: DATABASE_URL`, `namingStrategy: new SnakeNamingStrategy()`, `autoLoadEntities: true` and `synchronize: DB_SYNC === 'true'`.
3. Create all three entities now (`Monitor`, `CheckResult`, `Incident`) with their indexes:
   - On Monitor: `@Index(['nextCheckAt'], { where: '"is_active" = true' })`
   - On CheckResult: `@Index(['monitorId', 'checkedAt'])`
   - On Incident: `@Index('uq_open_incident', ['monitorId'], { unique: true, where: '"resolved_at" IS NULL' })`
   - Give each relation both a `@ManyToOne(() => Monitor, { onDelete: 'CASCADE' })` and an explicit `@Column() monitorId: string`.
4. Register a global `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })`.
5. Write `CreateMonitorDto`. Validate the URL with `@IsUrl({ require_tld: false, require_protocol: true, protocols: ['http', 'https'] })`; `require_tld: false` lets the localhost demo URLs pass. Apply the ranges from the data model with `@Min`/`@Max`. Then write `UpdateMonitorDto` as `PartialType(CreateMonitorDto)` plus an optional `isActive`.
6. Write `MonitorsService` CRUD.
   - **Pause:** set `status = 'PAUSED'` and resolve any open incident.
   - **Resume:** set `status = 'PENDING'`, `consecutiveFailures = 0` and `nextCheckAt = new Date()`.
7. Write `HealthController`, which runs `dataSource.query('SELECT 1')`.

**Done when:**
- create, list, get, patch and delete all work with curl;
- posting `{"url":"not a url"}` returns 400 with a readable message;
- `\d+ monitors`, `\d+ check_results` and `\d+ incidents` in psql show the indexes.


### Phase 2: Check engine (25 min)

Deps (api): `@nestjs/schedule`

1. Write `checks/transition.ts`, a pure state machine (see the snippet below), and `transition.spec.ts`. The spec must cover these cases:
   - UP stays UP;
   - one failure under the threshold keeps the current status;
   - reaching the threshold returns DOWN and OPEN;
   - an already DOWN monitor that fails again does not get a second OPEN;
   - a DOWN monitor that succeeds returns UP and RESOLVE;
   - PAUSED is never changed.
2. Write `checks/checker.service.ts`, which runs one HTTP check (snippet below). It never throws and always returns a `CheckOutcome`.
3. Add `MonitorsService.claimDue(limit)`, the `SKIP LOCKED` claim query (snippet below).
4. Write `checks/check-runner.service.ts` with `runAndRecord(monitorId)` (snippet below). It makes the HTTP call **outside** the transaction. It then writes everything in **one** transaction: lock the monitor row, insert the check result, apply `evaluateTransition`, update the monitor, and open or resolve the incident.
5. Write `checks/scheduler.service.ts`: an `@Interval(5000)` tick with an in-flight guard that calls `claimDue(50)` and then `Promise.allSettled(ids.map(runAndRecord))`. Log failures, and never let a tick throw.
6. `POST /monitors/:id/check` calls `runAndRecord` immediately and returns the check result.
7. Write the `demo/` module and register it with `ConditionalModule.registerWhen(DemoModule, (env) => env.DEMO_MODE === 'true')`. It contains `/demo/flaky`, `/demo/down`, and an `OnApplicationBootstrap` seed that runs only when `monitors` is empty. The seed creates these monitors:
   - GitHub: `https://github.com`, every 60 s
   - Wikipedia: `https://www.wikipedia.org`, every 60 s
   - Payments API (demo): `http://localhost:3000/api/demo/flaky`, every 10 s, threshold 2
   - Legacy reports (demo): `http://localhost:3000/api/demo/down`, every 30 s, `isPublic: false`

**Done when:**
- `npm test` passes;
- `SELECT count(*) FROM check_results` keeps growing;
- within about 2 minutes, the flaky monitor has opened and resolved at least one incident;
- the down monitor has exactly one open incident.


### Phase 3: Stats and status APIs (15 min)

Deps (api): `@nestjs/swagger`

1. Write `StatsService` with parameterized raw SQL (snippets below). It provides `summary`, `series`, `recentChecks`, `incidents`, `uptime24hAll`, and `recentByMonitor(ids, n)` (the LATERAL query).
2. Enrich `GET /monitors` with `uptime24h` and `recent`. That means one query for the monitors and one each for uptime and recent checks, with no N+1 queries.
3. Implement `GET /status` as specified, and leave out `url`.
4. Validate query parameters with DTOs: `range` with `@IsIn(['1h', '24h', '7d'])`, and `limit` with `@Type(() => Number) @Min(1) @Max(200)`.
5. Set up Swagger: a `DocumentBuilder` mounted at `/api/docs`, plus `"plugins": ["@nestjs/swagger"]` in the `compilerOptions` of `nest-cli.json` so that the DTOs document themselves.

**Done when:** every endpoint returns sensible numbers for the seeded monitors, and `/api/docs` loads.

### Phase 4: React UI (30 min)

Deps (web): `react-router @tanstack/react-query recharts tailwindcss @tailwindcss/vite`

1. In `vite.config.ts`, add the `tailwindcss()` plugin and `server.proxy: { '/api': 'http://localhost:3000' }`. `index.css` contains `@import "tailwindcss";`.
2. Build the data layer:
   - `client.ts`: `api<T>(path, init?)`, which throws an `Error` carrying the server's `message` on any non-2xx response. Nest's `message` can be a `string[]`; join it.
   - `types.ts`: mirrors the API contract.
   - `hooks.ts`: queries `useMonitors` (refetch every 10 s), `useMonitor`, `useStats(id, range)`, `useChecks`, `useIncidents` and `useStatus` (refetch every 30 s), and mutations `useCreateMonitor`, `useUpdateMonitor`, `useDeleteMonitor` and `useCheckNow`.
   - Query keys: `['monitors']`, `['monitors', id]`, `['monitors', id, 'stats', range]`, `['monitors', id, 'checks']`, `['monitors', id, 'incidents']`, `['status']`. Each mutation invalidates `['monitors']`, which matches every monitor key by prefix.
3. Routes: `/` for the dashboard, `/monitors/:id` for the detail page, and `/status` for the public status page. The status page has no app navigation, so it can be shared as-is.
4. **Dashboard:**
   - a summary strip with Up, Down, Paused and Total counts;
   - a responsive grid of `MonitorCard`s, each linking to its detail page and showing the status badge, name, host, 24h uptime, last latency, and an `UptimeBar` of `recent`;
   - an "Add monitor" button that opens `MonitorForm`, with defaults GET, 60 s, 5000 ms, threshold 2 and public.
5. **Detail page:**
   - a header with the name, URL and status, plus actions: Check now, Pause/Resume, and Delete (behind `confirm`);
   - 1h/24h/7d range tabs;
   - four `StatTile`s: Uptime, Avg latency, P95 latency and Checks;
   - a `LatencyChart` (a Recharts `AreaChart` of `series.avgMs` with HH:mm ticks);
   - an incidents table (start time, duration or "Ongoing", cause);
   - a recent checks table (time, code, latency, error).
6. **Status page:**
   - a full-width banner: green "All systems operational", amber "Partial outage" or red "Major outage";
   - one row per public monitor with its name, current status, 24h uptime %, and an `UptimeBar` of its last 60 checks;
   - an "Updated Xs ago" line.
7. `UptimeBar` pads to a fixed number of slots with gray "no data" segments, so all bars have the same width. Every query renders loading, error and empty states. Status colours: UP green, DOWN red, PENDING gray, PAUSED amber. Always show status as text as well as colour.
8. *Optional if behind:* drop the recent checks table and the range tabs, and fix the range at 1h.

**Done when:**
- a monitor created in the UI goes from PENDING to UP;
- the detail chart renders;
- Pause and Resume flip the badge;
- `/status` follows the flaky monitor as it goes down and comes back up.


### Phase 5: Dockerize (10 min)

1. Write multi-stage `api/Dockerfile` and `web/Dockerfile` (snippets below). Add a `.dockerignore` to each with `node_modules`, `dist` and `.env`.
2. Write `web/nginx.conf`: serve the SPA with `try_files $uri /index.html`, and proxy `/api/` to `http://api:3000`.
3. Write the full `docker-compose.yml` (snippet below), with healthchecks, `depends_on: condition: service_healthy`, and web on port 8080.

**Done when:** after `docker compose down -v && docker compose up --build`, http://localhost:8080 shows the seeded monitors turning green within about 30 s, and `/status` and `/api/docs` work through Nginx.

### Phase 6: Polish and verify (10 min)

1. Test from a fresh clone: clone into a temp dir, run `cp .env.example .env` and `docker compose up --build`, and fix anything that breaks.
2. Save screenshots of the Dashboard, the Detail page and the Status page to `docs/`, and replace the screenshot placeholder in README.
3. Remove the scaffold leftovers (`app.controller.ts`, `app.service.ts`, `app.controller.spec.ts`, the Hello World e2e test, the Vite demo assets), stray `console.log`s and dead code.
4. Tick the plan checkboxes in README.


---

## Key snippets

### Claim due monitors (safe with many API replicas)

```ts
// MonitorsService
async claimDue(limit: number): Promise<string[]> {
  // TypeORM's Postgres driver returns [rows, affectedCount] for UPDATE statements
  const [rows] = (await this.dataSource.query(
    `UPDATE monitors m
        SET next_check_at = now() + make_interval(secs => m.interval_seconds)
      WHERE m.id IN (
            SELECT id FROM monitors
             WHERE is_active AND next_check_at <= now()
             ORDER BY next_check_at
             LIMIT $1
             FOR UPDATE SKIP LOCKED)
  RETURNING m.id`,
    [limit],
  )) as [{ id: string }[], number];
  return rows.map((r) => r.id);
}
```

### Incident state machine (pure; unit-tested)

```ts
export type IncidentAction = 'OPEN' | 'RESOLVE' | 'NONE';
export interface TransitionInput { status: MonitorStatus; consecutiveFailures: number; failureThreshold: number }
export interface TransitionResult { status: MonitorStatus; consecutiveFailures: number; incident: IncidentAction }

export function evaluateTransition(m: TransitionInput, isUp: boolean): TransitionResult {
  if (m.status === 'PAUSED') {
    return { status: 'PAUSED', consecutiveFailures: m.consecutiveFailures, incident: 'NONE' };
  }
  if (isUp) {
    return { status: 'UP', consecutiveFailures: 0, incident: m.status === 'DOWN' ? 'RESOLVE' : 'NONE' };
  }
  const failures = m.consecutiveFailures + 1;
  if (m.status !== 'DOWN' && failures >= m.failureThreshold) {
    return { status: 'DOWN', consecutiveFailures: failures, incident: 'OPEN' };
  }
  return { status: m.status, consecutiveFailures: failures, incident: 'NONE' };
}
```

### Checker

```ts
export interface CheckOutcome { isUp: boolean; statusCode: number | null; responseTimeMs: number | null; error: string | null }

async check(m: Pick<Monitor, 'url' | 'method' | 'timeoutMs' | 'expectedStatus'>): Promise<CheckOutcome> {
  const started = performance.now();
  try {
    const res = await fetch(m.url, {
      method: m.method,
      redirect: 'follow',
      signal: AbortSignal.timeout(m.timeoutMs),
      headers: { 'user-agent': 'PulseBoard/1.0 (uptime monitor)' },
    });
    await res.body?.cancel(); // only the status matters; release the socket
    const responseTimeMs = Math.round(performance.now() - started); // time to response headers
    const isUp = m.expectedStatus ? res.status === m.expectedStatus : res.status < 400;
    return { isUp, statusCode: res.status, responseTimeMs, error: isUp ? null : `HTTP ${res.status}` };
  } catch (err) {
    return { isUp: false, statusCode: null, responseTimeMs: null, error: describeFetchError(err, m.timeoutMs) };
  }
}

function describeFetchError(err: unknown, timeoutMs: number): string {
  if (!(err instanceof Error)) return 'Unknown error';
  if (err.name === 'TimeoutError') return `Timeout after ${timeoutMs} ms`;
  const cause = (err as Error & { cause?: { code?: string } }).cause;
  return cause?.code ?? err.message; // undici reports network errors as "fetch failed" + cause.code
}
```

### Record a check (network I/O outside the transaction, writes inside one)

```ts
async runAndRecord(monitorId: string): Promise<CheckResult | null> {
  const monitor = await this.monitorRepo.findOneBy({ id: monitorId });
  if (!monitor) return null; // deleted after it was claimed
  const outcome = await this.checker.check(monitor); // never hold row locks during HTTP

  return this.dataSource.transaction(async (em) => {
    const m = await em.findOne(Monitor, { where: { id: monitorId }, lock: { mode: 'pessimistic_write' } });
    if (!m) return null;
    const check = await em.save(em.create(CheckResult, { monitorId, ...outcome }));
    const next = evaluateTransition(m, outcome.isUp);
    await em.update(Monitor, monitorId, {
      status: next.status,
      consecutiveFailures: next.consecutiveFailures,
      lastCheckedAt: check.checkedAt,
      lastResponseTimeMs: outcome.responseTimeMs,
    });
    if (next.incident === 'OPEN') {
      await em.insert(Incident, { monitorId, startedAt: check.checkedAt, cause: outcome.error ?? 'Check failed' });
    }
    if (next.incident === 'RESOLVE') {
      await em.update(Incident, { monitorId, resolvedAt: IsNull() }, { resolvedAt: check.checkedAt });
    }
    return check;
  });
}
```

### Stats SQL (`$2` = window, `$3` = bucket, both taken from the range map)

```sql
-- summary
SELECT count(*)::int                                                                  AS "totalChecks",
       round(100.0 * count(*) FILTER (WHERE is_up) / NULLIF(count(*), 0), 2)::float  AS "uptimePct",
       round(avg(response_time_ms) FILTER (WHERE is_up))::int                         AS "avgMs",
       round(percentile_cont(0.95) WITHIN GROUP (ORDER BY response_time_ms)
             FILTER (WHERE is_up))::int                                               AS "p95Ms"
  FROM check_results
 WHERE monitor_id = $1 AND checked_at >= now() - $2::interval;

-- series
SELECT date_bin($3::interval, checked_at, TIMESTAMPTZ '2000-01-01')        AS bucket,
       round(avg(response_time_ms) FILTER (WHERE is_up))::int              AS "avgMs",
       round(100.0 * count(*) FILTER (WHERE is_up) / count(*), 2)::float   AS "uptimePct"
  FROM check_results
 WHERE monitor_id = $1 AND checked_at >= now() - $2::interval
 GROUP BY bucket
 ORDER BY bucket;

-- last N checks for many monitors in one query (index-backed top-N per group)
SELECT m.id AS "monitorId", r.is_up AS "isUp", r.checked_at AS "checkedAt"
  FROM unnest($1::uuid[]) AS m(id)
 CROSS JOIN LATERAL (
       SELECT is_up, checked_at FROM check_results c
        WHERE c.monitor_id = m.id
        ORDER BY c.checked_at DESC
        LIMIT $2) r
 ORDER BY m.id, r.checked_at;

-- 24h uptime for all monitors
SELECT monitor_id AS "monitorId",
       round(100.0 * count(*) FILTER (WHERE is_up) / count(*), 2)::float AS "uptimePct"
  FROM check_results
 WHERE checked_at >= now() - interval '24 hours'
 GROUP BY monitor_id;

-- incidents with duration
SELECT id, started_at AS "startedAt", resolved_at AS "resolvedAt", cause,
       extract(epoch FROM coalesce(resolved_at, now()) - started_at)::int AS "durationSeconds"
  FROM incidents
 WHERE monitor_id = $1
 ORDER BY started_at DESC
 LIMIT 50;
```

### docker-compose.yml (Phase 0 uses only `db`; Phase 5 adds `api` and `web`)

```yaml
name: pulseboard

services:
  db:
    image: postgres:16-alpine
    environment:
      POSTGRES_USER: ${POSTGRES_USER:-pulse}
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:-pulse}
      POSTGRES_DB: ${POSTGRES_DB:-pulseboard}
    ports: ["${POSTGRES_PORT:-5433}:5432"]
    volumes: [pgdata:/var/lib/postgresql/data]
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U $${POSTGRES_USER} -d $${POSTGRES_DB}"]
      interval: 5s
      timeout: 3s
      retries: 10

  api:
    build: ./api
    environment:
      DATABASE_URL: postgres://${POSTGRES_USER:-pulse}:${POSTGRES_PASSWORD:-pulse}@db:5432/${POSTGRES_DB:-pulseboard}
      PORT: 3000
      DB_SYNC: ${DB_SYNC:-true}
      DEMO_MODE: ${DEMO_MODE:-true}
    depends_on:
      db: { condition: service_healthy }
    ports: ["3000:3000"]
    healthcheck:
      test: ["CMD-SHELL", "wget -qO- http://127.0.0.1:3000/api/health || exit 1"]
      interval: 10s
      timeout: 3s
      retries: 5
      start_period: 15s

  web:
    build: ./web
    ports: ["8080:80"]
    depends_on:
      api: { condition: service_healthy }

volumes:
  pgdata:
```

### api/Dockerfile

```dockerfile
FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/package*.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]
```

### web/Dockerfile and web/nginx.conf

```dockerfile
FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginx:stable-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
```

```nginx
server {
  listen 80;
  root /usr/share/nginx/html;
  index index.html;

  location /api/ {
    proxy_pass http://api:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  }

  location / {
    try_files $uri /index.html;
  }
}
```

---

## Conventions

- **Backend:**
  - Use one Nest module per feature, and keep controllers thin.
  - SQL lives in services. Raw SQL is always parameterized (`$1`) and aliases columns to camelCase (`AS "avgMs"`).
- **Frontend:**
  - Components never call `fetch`; all server state goes through the hooks in `src/api/hooks.ts`.
  - Style with Tailwind utility classes only, with no UI kit.
  - Use real `<button>`s and `<a>`s.
- **Dates:** the API sends ISO strings, and the browser formats them (`lib/format.ts`, `Intl`).
- **Errors:** keep Nest's default error shape `{ statusCode, message, error }`; the client shows `message`.
- **Commits:** one per numbered step; see "Git workflow".
- **Testing:** TESTING.md lists the test cases and expected results for every phase. Keep it in step with the code.

## Gotchas

- **The API is ESM** (Nest 12 scaffold). Relative imports must end in `.js` (`import { Monitor } from './monitor.entity.js'`), and `__dirname` does not exist (use `import.meta.dirname`). `api/AGENTS.md` has more Nest 12 notes.
- **Tests run on Vitest**, not Jest: use `vi.fn()` and `vi.spyOn()`. Globals (`describe`, `it`, `expect`) are enabled. `npm test` runs `*.spec.ts`; `npm run test:e2e` runs `test/*.e2e-spec.ts`.
- **Lint is oxlint** with `typescript/no-explicit-any` set to `error`, and `no-floating-promises` on. Run `npm run lint` in both apps before each commit.
- **Postgres is on host port 5433**, because another project's Postgres already uses 5432 on this machine. Inside Compose it is still `db:5432`.
- The Nest CLI scaffold adds `@nestjs/observe` (hosted telemetry) and `nest deploy`. Both were removed on purpose; do not add them back.
- With TypeORM's Postgres driver, `dataSource.query()` returns `[rows, affectedCount]` for `UPDATE`/`DELETE` (including `RETURNING`), but plain `rows` for `SELECT`.
- `pg` returns `bigint` and `numeric` as **strings**. Cast them in SQL (`::int`, `::float`). `check_results.id` stays a `string` in TypeScript.
- TypeORM's default `Date` column type is `timestamp` without a time zone. Always set `type: 'timestamptz'`, including on `@CreateDateColumn` and `@UpdateDateColumn`.
- Node's `fetch` throws `TypeError: fetch failed` for network errors. The real reason, such as `ECONNREFUSED` or `ENOTFOUND`, is in `err.cause.code`.
- Always cancel or consume the response body. Otherwise sockets leak under load.
- `@IsUrl` rejects `localhost` unless you pass `require_tld: false`.
- Inside Docker, `localhost` is the container itself. The demo monitors call `http://localhost:3000/...`, which works because the checker runs inside the API container.
- `nest build` writes `dist/main.js` only while all the TypeScript lives under `src/`. A `.ts` file at the root moves the output to `dist/src/main.js`.
- `@Interval` runs in every replica. That is safe, because claiming happens in SQL with `SKIP LOCKED`.
- If `synchronize` fails after an entity change, run `docker compose down -v`. Development data is disposable.

## Stretch goals (only after Phase 6; ordered by resume value per minute)

1. **Alerts (20 min):** add an optional `webhookUrl` per monitor. On incident OPEN and RESOLVE, POST Slack- and Discord-compatible JSON *after* the transaction commits.
2. **Prove horizontal scaling (15 min):**
   - Remove the api host port mapping and run `docker compose up -d --scale api=3`.
   - Guard the seed with `pg_advisory_xact_lock` so that only one replica seeds.
   - Show that no monitor was checked twice within its interval:
     `SELECT monitor_id, min(gap) FROM (SELECT monitor_id, checked_at - lag(checked_at) OVER (PARTITION BY monitor_id ORDER BY checked_at) AS gap FROM check_results) t GROUP BY monitor_id;`
3. **Migrations (20 min):** set `DB_SYNC=false`, generate the initial TypeORM migration, and run migrations on boot.
4. **CI (15 min):** a GitHub Actions workflow that runs lint and `npm test` for both apps, plus `docker compose build`.
5. **Live updates (30 min):** use Server-Sent Events (`@Sse`) to push check results to the UI instead of polling.
6. **Retention (20 min):** a daily `@Cron` job that deletes checks older than 30 days, or monthly partitions on `check_results`.
7. **SSRF guard (20 min):** when `DEMO_MODE=false`, resolve the hostname and reject private, loopback and link-local addresses.
8. **Auth (30 min):** a single admin account with JWT on the write routes. `/status` and `GET /health` stay public.
