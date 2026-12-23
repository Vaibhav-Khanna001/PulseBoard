# Benchmark: how many monitors one worker can check

**Question:** can PulseBoard check 10,000 monitors every 60 seconds (167 checks/s), and what does it take?

**Short answer:** yes. One worker sustained **20,000 monitors at 60 s (337 checks/s)**, with every monitor checked on schedule and the API answering in under 50 ms at p95. Getting there took two fixes that the benchmark found: a throughput cap of 10 checks/s per worker, and an interval drift that made 60-second monitors run every 65 seconds.

## Method

[`bench/benchmark.sh`](../bench/benchmark.sh) runs against a live Docker Compose stack:

1. Inserts N HTTP monitors with a 60 s interval, their first checks spread evenly over one minute.
2. Waits 90 s to reach a steady state, then measures for 2 minutes.
3. Reports checks per second, how many monitors were checked, the gap between consecutive checks of the same monitor, monitors left overdue, and the latency of `GET /api/status` sampled once a second during the run.
4. Deletes the benchmark monitors.

The monitors call the demo service on the worker's own localhost, which answers in 20–80 ms. Each check therefore still goes through the full path (claim, HTTP request, one transaction that writes the check result and updates the monitor), but the numbers measure PulseBoard rather than the internet.

```bash
docker compose up -d --wait --scale worker=1
bench/benchmark.sh 10000 2     # monitors, minutes to measure
```

**Environment:** a MacBook Pro (Apple M1 Pro, 10 cores, 16 GB) running Docker Desktop 29 with a 10-CPU, 8 GB VM. PostgreSQL 16, Node 22, every container on the same machine, default settings (a 10-connection pool per process, at most 200 checks in flight per worker).

## Results

| Run | Monitors | Workers | Checks/s (target) | Checked | Gap p50 · p95 · max | API p95 |
|---|---|---|---|---|---|---|
| Before: one batch per tick | 10,000 | 1 | **9.9** (167) | 1,198 | n/a: few checked twice | 30 ms |
| Scheduler drains its backlog | 10,000 | 1 | 154.7 (167) | 10,000 | 64.4 · 64.8 · 65.0 s | 33 ms |
| … plus a second worker | 10,000 | 2 | 166.2 (167) | 10,000 | 60.3 · 64.3 · 64.6 s | 34 ms |
| Scheduled from the due time | 10,000 | 1 | 162.3 (167) | 10,000 | **60.0 · 61.1** · 64.4 s | 34 ms |
| Final | **20,000** | 1 | **336.7** (333) | 20,000 | 60.7 · 63.7 · 64.0 s | **48 ms** |
| Final | 20,000 | 2 | 334.5 (333) | 20,000 | 61.2 · 64.2 · 68.1 s | 454 ms |

"Gap" is the time between two checks of the same monitor; on a perfect schedule it is exactly 60 s. Checks per second can read slightly under target because checks at the edges of the 2-minute window fall outside it.

## What the benchmark found

### 1. One worker could do only 10 checks a second

Each 5-second tick claimed a single batch of 50 monitors, so a worker could never exceed 50 / 5 s = 10 checks/s, however fast the checks were. At 10,000 monitors, 88 % were not checked at all during the measurement.

**Fix** ([`scheduler.service.ts`](../api/src/checks/scheduler.service.ts)): a tick keeps claiming while full batches come back, and while there is a backlog, every finished check frees a slot that is refilled at once. Throughput is now bounded by the 200-check concurrency limit and by how fast checks finish, not by the tick. A unit test guards against an endless loop when a claim returns only monitors that are already running.

### 2. Monitors ran every 65 seconds instead of 60

After the first fix, the gap between checks clustered tightly around 64.6 s, while the worker sat idle between bursts. The claim set `next_check_at = now() + interval`. A monitor claimed a fraction of a second after the tick at T was next due at T + 60 + ε, just missing the tick at T + 60, so it waited for T + 65. With one process, every monitor's interval stretched by one tick. A second worker hid the problem (its ticks fall in between), which is why the 2-worker row looked healthier.

**Fix** ([`monitors.service.ts`](../api/src/monitors/monitors.service.ts)): schedule the next check from when the current one was due (`next_check_at + interval`). A monitor more than one interval behind, for example after the workers were down, skips ahead to `now() + interval` instead of firing a burst of catch-up checks. Integration tests cover both cases. The median gap is now 60.0 s.

## Reading the numbers

- **Where the limit is.** At 20,000 monitors one worker kept up, and the database sustained about 340 check transactions a second. A second worker added nothing at this load, because one was already enough.
- **API latency with two workers.** In the 20,000-monitor run with two workers, API latency at p95 rose to 454 ms (from 48 ms with one). The cause was not isolated. Likely candidates are both workers holding a full connection pool each against one PostgreSQL that shares 10 CPUs with everything else, and the 10-minute roll-up job aggregating about a million fresh rows during the run. In production the API and database would not share a laptop, but the result is a reminder that adding workers adds database load.
- **Real monitors during the heavy runs.** Monitors of real sites on the same worker saw sporadic DNS failures and timeouts during the 20,000-monitor runs. This was not investigated further. Node resolves host names on a small shared thread pool, which is a plausible bottleneck under load.
- **What a check costs.** Each check is one claim (shared by a batch of up to 50), one read, and one transaction of 3–4 statements. At 20,000 monitors on a 60 s interval that is about 29 million check rows a day; raw rows are kept 7 days and hourly roll-ups 100 days ([ADR 0003](adr/0003-hourly-rollups-with-latency-histograms.md)).

## Not measured

- Endpoints that are slow or time out. A 30 s timeout holds a slot for 30 s, so the 200-check limit, not the database, would bound throughput; more workers help there.
- A database on its own machine, more than 2 workers, or more than 20,000 monitors.
- Long-run effects such as table bloat and autovacuum over days.
