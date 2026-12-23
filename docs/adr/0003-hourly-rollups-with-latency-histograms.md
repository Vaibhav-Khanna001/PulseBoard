# 0003. Long ranges read hourly roll-ups with latency histograms

**Status:** Accepted

## Context

A monitor checked every 30 s produces about 260,000 rows in 90 days. Computing 90-day uptime and percentiles from raw rows on every page view, for every monitor on the status page, does not scale, and keeping raw rows forever makes the table and its index grow without bound. Exact percentiles cannot be added up from smaller periods.

## Decision

Every 10 minutes a job folds finished hours into `check_rollups_hourly (monitor_id, hour)`: check count, successful checks, latency sum and count, and a 24-bucket latency histogram. Bucket bounds run from 25 ms to 10 s, and from 100 ms up each bucket's upper bound is at most 1.5× its lower bound. Ranges of 30 and 90 days, the status page's 90 daily bars and the SLO's 30-day budget read roll-ups; ranges up to 7 days read raw checks. Raw checks are deleted after 7 days, but never before their hour is rolled up; roll-ups after 100 days.

Percentiles over roll-ups are interpolated inside the histogram bucket that holds them. The job takes an advisory lock, so replicas take turns instead of writing the same rows.

## Consequences

- A 90-day query reads at most 2,160 small rows per monitor, independent of interval.
- Long-range percentiles are estimates: within 1–2 % with a hundred or more checks in the window, about 10 % off with only a dozen. Integration tests compare roll-up stats with raw stats on known data.
- Changing bucket bounds needs a migration that rebuilds the histograms.
- Roll-up figures lag the live data by up to 10 minutes.
- If retention ever becomes expensive, monthly partitions of `check_results` would turn `DELETE` into `DROP PARTITION`; at current volumes it is not needed.
