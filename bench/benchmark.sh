#!/usr/bin/env bash
# Load test: adds N monitors that are checked every 60 s, measures for a few minutes,
# then deletes them again. Run it against a running Docker stack:
#
#   docker compose up -d --wait --scale worker=2
#   bench/benchmark.sh 10000 3        # 10,000 monitors, measure for 3 minutes
#
# COMPOSE="docker compose -p other" points it at another Compose project.
# The monitors call the demo service on the worker's own localhost (20–80 ms),
# so the numbers measure PulseBoard, not the internet.
set -euo pipefail

N=${1:-10000}
MINUTES=${2:-3}
INTERVAL=60
WARMUP=$((INTERVAL + 30))
COMPOSE=${COMPOSE:-docker compose}
WEB=${WEB:-http://localhost:${WEB_PORT:-8080}}

sql() { $COMPOSE exec -T db psql -U "${POSTGRES_USER:-pulse}" -d "${POSTGRES_DB:-pulseboard}" -v ON_ERROR_STOP=1 -qtAX -c "$1"; }
cleanup() { sql "DELETE FROM monitors WHERE name LIKE 'bench %'" >/dev/null; }
trap cleanup EXIT

workers=$($COMPOSE ps -q worker | wc -l | tr -d ' ')
echo "Workers: $workers · monitors: $N every ${INTERVAL}s (needs $((N / INTERVAL)) checks/s)"

cleanup
# Spread the first checks over one interval, as real monitors created over time would be.
sql "INSERT INTO monitors (name, url, interval_seconds, is_public, next_check_at)
     SELECT 'bench ' || g, 'http://localhost:3000/api/demo/auth', $INTERVAL, false,
            now() + random() * interval '$INTERVAL seconds'
       FROM generate_series(1, $N) g"
echo "Warming up for ${WARMUP}s..."
sleep "$WARMUP"

start=$(sql "SELECT now()")
echo "Measuring for ${MINUTES} min from $start..."
# Meanwhile, time a public API read every second, to see whether check load slows the API.
api_ms=()
end=$(( $(date +%s) + MINUTES * 60 ))
while [ "$(date +%s)" -lt "$end" ]; do
  api_ms+=("$(curl -s -o /dev/null -w '%{time_total}' "$WEB/api/status")")
  sleep 1
done
finish=$(sql "SELECT now()")

sql "
WITH c AS (
  SELECT r.monitor_id, r.checked_at,
         extract(epoch FROM r.checked_at - lag(r.checked_at) OVER w) AS gap
    FROM check_results r JOIN monitors m ON m.id = r.monitor_id
   WHERE m.name LIKE 'bench %' AND r.checked_at BETWEEN '$start' AND '$finish'
  WINDOW w AS (PARTITION BY r.monitor_id ORDER BY r.checked_at)
)
SELECT format(
  E'Checks per second: %s (target %s)\n'
  'Monitors checked: %s of %s\n'
  'Gap between checks of one monitor (s): p50 %s · p95 %s · p99 %s · max %s · min %s\n'
  'Monitors overdue by more than 10 s at the end: %s',
  round(count(*) / extract(epoch FROM '$finish'::timestamptz - '$start'::timestamptz), 1), round($N / $INTERVAL.0, 1),
  count(DISTINCT monitor_id), $N,
  round(percentile_cont(0.50) WITHIN GROUP (ORDER BY gap)::numeric, 1),
  round(percentile_cont(0.95) WITHIN GROUP (ORDER BY gap)::numeric, 1),
  round(percentile_cont(0.99) WITHIN GROUP (ORDER BY gap)::numeric, 1),
  round(max(gap)::numeric, 1), round(min(gap)::numeric, 1),
  (SELECT count(*) FROM monitors WHERE name LIKE 'bench %' AND next_check_at < now() - interval '10 seconds'))
FROM c"
printf '%s\n' "${api_ms[@]}" | sort -n | awk '{ a[NR] = $1 * 1000 } END {
  printf "GET /api/status during the run (ms): p50 %.0f · p95 %.0f · max %.0f (%d requests)\n", a[int(NR*0.5)], a[int(NR*0.95)], a[NR], NR }'
echo "Deleting the benchmark monitors..."
