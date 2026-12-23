# 0004. SLO alerts use multi-window burn rates

**Status:** Accepted

## Context

"Alert when a check fails" pages on every blip; "alert when 30-day uptime drops below target" pages days after the damage is done, and keeps paging long after the problem is fixed. Users who set an SLO such as 99.9 % want to know when the error budget is being spent fast enough to matter.

## Decision

Follow the multi-window, multi-burn-rate method from Google's *SRE Workbook*. The burn rate is the error rate divided by the budget (1 − target). Two levels:

| Level | Burn rate | Windows (both must exceed) | Meaning |
|---|---|---|---|
| Page | 14.4× | 1 h and 5 min | 2 % of the monthly budget gone in an hour |
| Ticket | 6× | 6 h and 30 min | 5 % gone in 6 hours |

The long window proves the burn is real; the short one proves it is still happening, so the alert clears soon after recovery. Checks are sparse compared with request traffic, so a level also needs at least two failed checks in its long window. The rules are pure functions. The level last alerted on is stored on the monitor and changed with a compare-and-set, so each change alerts once across replicas, and an all-clear is sent when the burn stops.

## Consequences

- The SLO counts checks, not minutes: 99.9 % means 0.1 % of checks may fail. For a monitor whose interval changes this differs slightly from a time-based SLO.
- Thresholds are fixed, not configurable per monitor, to keep the feature explainable.
- Integration tests replay known histories and expect exact burn rates and levels.
