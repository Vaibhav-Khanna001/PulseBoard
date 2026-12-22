import { MONITOR_LIMITS } from '../monitors/monitor.types.js';

/**
 * Upper bounds (ms) of the latency histogram buckets in check_rollups_hourly.
 * Bucket i counts checks below LATENCY_BUCKETS_MS[i]; the last bucket counts
 * everything from 10 s up to the longest timeout. From 100 ms up, each upper
 * bound is at most 1.5x its lower bound, which limits how far an interpolated
 * percentile can drift from the exact one. Changing these needs a migration
 * that rebuilds the histograms.
 */
export const LATENCY_BUCKETS_MS = [
  25, 50, 75, 100, 150, 200, 250, 300, 400, 500, 600, 700, 800, 1000, 1250, 1500, 2000, 2500, 3000,
  4000, 5000, 7500, 10000,
] as const;

/** Number of histogram buckets: one per bound plus the overflow bucket. */
export const HISTOGRAM_SIZE = LATENCY_BUCKETS_MS.length + 1;

/**
 * SQL for the histogram array of one GROUP BY row. Built only from the
 * constants above, never from input. width_bucket returns 0 below the first
 * bound and n at or above the last, which maps directly onto array slots.
 */
export const HISTOGRAM_SQL = `ARRAY[${Array.from(
  { length: HISTOGRAM_SIZE },
  (_, i) =>
    `count(*) FILTER (WHERE is_up AND width_bucket(response_time_ms, ARRAY[${LATENCY_BUCKETS_MS.join(',')}]) = ${i})`,
).join(', ')}]::int[]`;

/**
 * Estimates a quantile (0–1) from bucket counts, interpolating linearly inside
 * the bucket where it falls, as Prometheus's histogram_quantile does.
 * Returns null when there are no samples.
 */
export function histogramQuantile(counts: readonly number[], q: number): number | null {
  const total = counts.reduce((a, b) => a + b, 0);
  if (total === 0) return null;
  const rank = q * total;
  let seen = 0;
  for (let i = 0; i < counts.length; i++) {
    if (counts[i] > 0 && seen + counts[i] >= rank) {
      const lower = i === 0 ? 0 : LATENCY_BUCKETS_MS[i - 1];
      const upper = LATENCY_BUCKETS_MS[i] ?? MONITOR_LIMITS.timeoutMs.max;
      return Math.round(lower + ((upper - lower) * (rank - seen)) / counts[i]);
    }
    seen += counts[i];
  }
  return null;
}

/** p50, p95 and p99 estimated from one histogram; all null without samples. */
export function latencyPercentiles(counts: readonly number[]): {
  p50Ms: number | null;
  p95Ms: number | null;
  p99Ms: number | null;
} {
  return {
    p50Ms: histogramQuantile(counts, 0.5),
    p95Ms: histogramQuantile(counts, 0.95),
    p99Ms: histogramQuantile(counts, 0.99),
  };
}
