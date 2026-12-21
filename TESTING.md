# Testing PulseBoard

This file has test cases for every build phase: how to run each one and what result to expect. Run a phase's tests as soon as it is finished; the tests of earlier phases should keep passing.

Ports used in development:

| Service | URL |
|---|---|
| PostgreSQL | `localhost:5433` (user `pulse`, password `pulse`, database `pulseboard`) |
| API (dev) | http://localhost:3000/api |
| Web (dev) | http://localhost:5173 |
| Full stack in Docker (Phase 5+) | http://localhost:8080 |

The `curl` examples use `jq` to format JSON. Install it with `brew install jq`, or drop the `| jq` part.

Some examples reuse a monitor id. Save it once after creating a monitor:

```bash
ID=$(curl -s localhost:3000/api/monitors | jq -r '.[0].id')
```

---

## Phase 0: Scaffold

| # | Test | How | Expected result |
|---|---|---|---|
| 0.1 | Database container is healthy | `docker compose ps` | `pulseboard-db-1` shows `Up ... (healthy)` and `0.0.0.0:5433->5432/tcp` |
| 0.2 | Database accepts connections | `docker compose exec db psql -U pulse -d pulseboard -c 'select version();'` | One row starting with `PostgreSQL 16.` |
| 0.3 | API starts | `cd api && npm run start:dev` | Log ends with `Nest application successfully started` and `PulseBoard API listening on http://localhost:3000/api` |
| 0.4 | Global `/api` prefix works | `curl -i localhost:3000/api` | `HTTP/1.1 200 OK`, body `Hello World!` (scaffold route; removed in Phase 6) |
| 0.5 | Nothing is served outside `/api` | `curl -i localhost:3000/` | `HTTP/1.1 404 Not Found` with an HTML body `Cannot GET /` (Express's default; unknown paths *under* `/api` get Nest's JSON 404) |
| 0.6 | API unit and e2e tests pass | `cd api && npm test && npm run test:e2e` | Vitest prints `Tests  1 passed (1)` for each run |
| 0.7 | API production build works | `cd api && npm run build && ls dist/main.js` | Build exits 0 and prints `dist/main.js` |
| 0.8 | Web dev server starts | `cd web && npm run dev`, open http://localhost:5173 | The Vite + React starter page with a working counter button |
| 0.9 | Web production build works | `cd web && npm run build` | `✓ built in ...`, with `dist/index.html` created |
| 0.10 | Secrets and build output are not tracked | `git status --short` after the steps above | No `.env`, `node_modules/` or `dist/` entries |
| 0.11 | History shows each step | `git log --oneline` | One commit per Phase 0 step, oldest at the bottom |

## Phase 1: Schema and monitor CRUD

Start the database and the API first (`docker compose up -d db`, then `cd api && npm run start:dev`).

| # | Test | How | Expected result |
|---|---|---|---|
| 1.1 | Health check reaches the DB | `curl -s localhost:3000/api/health` | `{"status":"ok","db":"up"}` |
| 1.2 | Create a monitor with defaults | `curl -s -X POST localhost:3000/api/monitors -H 'content-type: application/json' -d '{"name":"Example","url":"https://example.com"}' \| jq` | `201`; the body has an `id` (uuid), `status: "PENDING"`, `method: "GET"`, `intervalSeconds: 60`, `timeoutMs: 5000`, `failureThreshold: 2`, `isActive: true`, `isPublic: true`, `expectedStatus: null` |
| 1.3 | localhost URLs are accepted | POST with `"url":"http://localhost:3000/api/health"` | `201` |
| 1.4 | Invalid URL is rejected | POST with `"url":"not a url"` | `400`, `message` contains `"url must be a URL address"` |
| 1.5 | Non-http protocol is rejected | POST with `"url":"ftp://example.com"` | `400`, `message` contains `"url must be a URL address"` |
| 1.6 | Interval out of range | POST with `"intervalSeconds":5` | `400`, `message` contains `"intervalSeconds must not be less than 10"` |
| 1.7 | Unknown fields are rejected | POST with an extra `"foo":1` | `400`, `message` contains `"property foo should not exist"` |
| 1.8 | Missing name | POST with only `url` | `400`, `message` contains `"name should not be empty"` |
| 1.9 | List | `curl -s localhost:3000/api/monitors \| jq length` | The number of monitors created so far |
| 1.10 | Get one | `curl -s localhost:3000/api/monitors/$ID \| jq .name` | The monitor's name |
| 1.11 | Malformed id | `curl -s localhost:3000/api/monitors/abc` | `400`, `"Validation failed (uuid is expected)"` |
| 1.12 | Unknown id | `curl -s localhost:3000/api/monitors/00000000-0000-4000-8000-000000000000` | `404`, `"Monitor not found"` |
| 1.13 | Partial update | `curl -s -X PATCH localhost:3000/api/monitors/$ID -H 'content-type: application/json' -d '{"name":"Renamed"}' \| jq .name` | `"Renamed"`; other fields unchanged |
| 1.14 | Pause | PATCH `{"isActive":false}` | `isActive: false`, `status: "PAUSED"` |
| 1.15 | Resume | PATCH `{"isActive":true}` | `isActive: true`, `status: "PENDING"`, `consecutiveFailures: 0` |
| 1.16 | Delete | `curl -s -o /dev/null -w '%{http_code}' -X DELETE localhost:3000/api/monitors/$ID`, then GET it | `204`, then `404` |
| 1.17 | Indexes exist | `docker compose exec db psql -U pulse -d pulseboard -c '\di'` | Index on `monitors(next_check_at)`, on `check_results(monitor_id, checked_at)`, and the unique index `uq_open_incident` on `incidents` |
| 1.18 | Columns are snake_case | `docker compose exec db psql -U pulse -d pulseboard -c '\d monitors'` | Columns such as `interval_seconds` and `next_check_at`, and every timestamp is `timestamp with time zone` |

## Phase 2: Check engine

| # | Test | How | Expected result |
|---|---|---|---|
| 2.1 | State-machine unit tests | `cd api && npm test` | All `transition.spec.ts` cases pass (UP stays UP; under threshold keeps status; reaching threshold gives DOWN + OPEN; DOWN failing again gives no second OPEN; DOWN recovering gives UP + RESOLVE; PAUSED unchanged) |
| 2.2 | Demo monitors are seeded | Start the API with an empty DB (`docker compose down -v && docker compose up -d db`), then `curl -s localhost:3000/api/monitors \| jq '.[].name'` | `GitHub`, `Wikipedia`, `Payments API (demo)`, `Legacy reports (demo)` |
| 2.3 | Seed runs only once | Restart the API, then list again | Still 4 monitors |
| 2.4 | Demo endpoints | `for i in $(seq 10); do curl -s -o /dev/null -w '%{http_code} ' localhost:3000/api/demo/flaky; done; curl -s -o /dev/null -w '%{http_code}' localhost:3000/api/demo/down` | A mix of mostly `200` and some `500`, then `503` |
| 2.5 | Checks are recorded | Run `docker compose exec db psql -U pulse -d pulseboard -c 'select count(*) from check_results;'` twice, 30 s apart | The count grows |
| 2.6 | Real sites go UP | After about 1 minute, `curl -s localhost:3000/api/monitors \| jq '.[] \| {name,status}'` | GitHub and Wikipedia are `UP` |
| 2.7 | Down monitor opens exactly one incident | `... -c "select m.name, count(*) from incidents i join monitors m on m.id = i.monitor_id where i.resolved_at is null group by 1;"` | `Legacy reports (demo)` with count `1` (never more), and its status is `DOWN` |
| 2.8 | Flaky monitor opens and resolves incidents | After about 2–3 minutes: `... -c "select started_at, resolved_at, cause from incidents i join monitors m on m.id = i.monitor_id where m.name like 'Payments%';"` | At least one row with `resolved_at` set and `cause` = `HTTP 500` |
| 2.9 | Check now | `curl -s -X POST localhost:3000/api/monitors/$ID/check \| jq` | `201`; a check result with `isUp`, `statusCode`, `responseTimeMs`, `checkedAt` |
| 2.10 | Connection refused is reported clearly | Create a monitor with `"url":"http://localhost:9"`, then call check now on it | `isUp: false`, `statusCode: null`, `error: "ECONNREFUSED"` |
| 2.11 | Timeouts are enforced | Create a monitor with `"url":"http://10.255.255.1","timeoutMs":1000`, then call check now on it | Returns after about 1 s with `error: "Timeout after 1000 ms"` |
| 2.12 | Paused monitors are not checked | Pause a monitor, wait 2 × its interval, then count its rows in `check_results` | The count does not change |
| 2.13 | One slow endpoint does not block others | With the 2.11 monitor active, watch the other monitors' `lastCheckedAt` | They keep updating on schedule |

## Phase 3: Stats and status APIs

| # | Test | How | Expected result |
|---|---|---|---|
| 3.1 | Summary stats | `curl -s "localhost:3000/api/monitors/$ID/stats?range=1h" \| jq` | `uptimePct` between 0 and 100 (number), `avgMs` and `p95Ms` integers with `p95Ms >= avgMs`, `totalChecks > 0`, and a `series` array |
| 3.2 | Series buckets | Same call; `jq '.series[0]'` | `{ bucket: ISO timestamp, avgMs, uptimePct }`; buckets are 1 minute apart for `1h` |
| 3.3 | Default range | Call without `?range` | Same shape as `range=24h` |
| 3.4 | Invalid range | `?range=2d` | `400`, `"range must be one of the following values: 1h, 24h, 7d"` |
| 3.5 | Recent checks, limit enforced | `/checks?limit=5`, then `/checks?limit=500` | 5 items, newest first; then `400`, `"limit must not be greater than 200"` |
| 3.6 | Incident history | `/monitors/<flaky id>/incidents` | Newest first; every item has `durationSeconds`; ongoing items have `resolvedAt: null` |
| 3.7 | Enriched list | `curl -s localhost:3000/api/monitors \| jq '.[0] \| {uptime24h, recent: (.recent \| length)}'` | `uptime24h` is a number (or `null` before the first check); `recent` has at most 30 booleans |
| 3.8 | Status page data | `curl -s localhost:3000/api/status \| jq` | `overall` is one of `OPERATIONAL`, `PARTIAL_OUTAGE`, `MAJOR_OUTAGE`; `monitors` excludes `Legacy reports (demo)` (not public) |
| 3.9 | Status page hides URLs | `curl -s localhost:3000/api/status \| grep -c '"url"'` | `0` |
| 3.10 | Overall status logic | Pause every public monitor except the flaky one, and watch `/api/status` | `overall` flips between `OPERATIONAL` and `MAJOR_OUTAGE` as the flaky monitor goes up and down |
| 3.11 | Swagger | Open http://localhost:3000/api/docs | Swagger UI listing the monitors, stats, status and health routes, with DTO schemas |

## Phase 4: React UI

Run the API and `cd web && npm run dev`, then open http://localhost:5173.

| # | Test | How | Expected result |
|---|---|---|---|
| 4.1 | Dashboard loads | Open `/` | Summary strip with Up/Down/Paused/Total counts that match the API; one card per monitor |
| 4.2 | Live refresh | Leave the dashboard open for 30 s | Cards update without a reload (the flaky monitor's bar changes) |
| 4.3 | Add a monitor | **Add monitor**, enter a name and `https://example.com`, then save | Form closes; a new card appears as `PENDING` and turns `UP` within its interval |
| 4.4 | Form validation | Submit `not a url` | The server's message is shown in the form; nothing is created |
| 4.5 | Detail page | Click a card | Header with name, URL and status; four stat tiles; latency chart; incidents table; recent checks table |
| 4.6 | Range tabs | Switch between 1h, 24h and 7d | Stat tiles and chart reload for the selected range |
| 4.7 | Check now | Click **Check now** | A new row appears at the top of recent checks |
| 4.8 | Pause and resume | Click **Pause**, then **Resume** | Badge changes to `PAUSED` (amber), then `PENDING` and back to `UP` |
| 4.9 | Delete | Click **Delete** and confirm | Redirects to the dashboard; the card is gone |
| 4.10 | Status page | Open `/status` | Banner colour and text match `overall`; one row per public monitor with an uptime bar of 60 slots; "Updated Xs ago" |
| 4.11 | Loading and error states | Stop the API and reload | A readable error message instead of a blank page; the page recovers when the API is back |
| 4.12 | Empty state | Delete every monitor | Dashboard explains there are no monitors and offers **Add monitor** |
| 4.13 | Type check and build | `cd web && npm run build` | Exits 0 with no TypeScript errors |

## Phase 5: Docker

Stop the dev servers first, then run `docker compose down -v && docker compose up --build -d`.

| # | Test | How | Expected result |
|---|---|---|---|
| 5.1 | All services healthy | `docker compose ps` | `db` and `api` are `healthy`; `web` is `Up` |
| 5.2 | App served through Nginx | Open http://localhost:8080 | Dashboard with the seeded monitors turning green within about 30 s |
| 5.3 | API through the proxy | `curl -s localhost:8080/api/health` | `{"status":"ok","db":"up"}` |
| 5.4 | SPA deep links | `curl -s -o /dev/null -w '%{http_code}' localhost:8080/status` and reload `/monitors/<id>` in the browser | `200`, and the page renders (no Nginx 404) |
| 5.5 | Swagger through the proxy | Open http://localhost:8080/api/docs | Swagger UI loads |
| 5.6 | API runs as non-root | `docker compose exec api whoami` | `node` |
| 5.7 | Data survives a restart | `docker compose restart`, then list monitors | Same monitors and history |
| 5.8 | Reset works | `docker compose down -v && docker compose up -d`, then list monitors | Only the 4 seeded monitors again |
| 5.9 | Image sizes are reasonable | `docker images \| grep pulseboard` | `api` well under 400 MB, `web` under 100 MB |

## Phase 6: Polish and verify

| # | Test | How | Expected result |
|---|---|---|---|
| 6.1 | Clean clone works | `git clone https://github.com/Vaibhav-Khanna001/PulseBoard.git /tmp/pb && cd /tmp/pb && cp .env.example .env && docker compose up --build` | Everything in Phase 5 passes with no manual fixes |
| 6.2 | Scaffold leftovers removed | `curl -i localhost:8080/api` | `404` (the "Hello World" route is gone) |
| 6.3 | All tests pass | `cd api && npm test` and `cd web && npm run build` | Both exit 0 |
| 6.4 | Lint is clean | `cd api && npm run lint` and `cd web && npm run lint` | No errors |
| 6.5 | README is accurate | Follow the README Quick start word for word | Every URL and command works as written; screenshots show in the README |
