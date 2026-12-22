/**
 * Service level objectives: the error budget and how fast it is burning.
 * Pure functions, unit-tested; SloService feeds them counts from the database.
 *
 * An SLO target of 99.9 % over 30 days allows 0.1 % of checks to fail: that is
 * the error budget. The burn rate is the error rate divided by that allowance:
 * 1 spends the budget exactly over the 30 days, 14.4 spends it in about 2 days.
 */

export const SLO_WINDOW_DAYS = 30;
export const SLO_LIMITS = { min: 90, max: 99.999 } as const;

export const BURN_WINDOWS = ['5m', '30m', '1h', '6h'] as const;
export type BurnWindow = (typeof BURN_WINDOWS)[number];

export const SLO_ALERT_LEVELS = ['NONE', 'TICKET', 'PAGE'] as const;
export type SloAlertLevel = (typeof SLO_ALERT_LEVELS)[number];

export interface WindowCounts {
  total: number;
  failed: number;
}

/**
 * Multi-window, multi-burn-rate alerting from the Google SRE workbook, for a
 * 30-day SLO. Each level needs a long window (is a real share of the budget
 * gone?) and a short one (is it still burning now, or already over?).
 * - PAGE: 2 % of the monthly budget gone in an hour (14.4x over 1 h and 5 m).
 * - TICKET: 5 % gone in six hours (6x over 6 h and 30 m).
 */
export const BURN_RULES: {
  level: Exclude<SloAlertLevel, 'NONE'>;
  long: BurnWindow;
  short: BurnWindow;
  rate: number;
}[] = [
  { level: 'PAGE', long: '1h', short: '5m', rate: 14.4 },
  { level: 'TICKET', long: '6h', short: '30m', rate: 6 },
];

/**
 * Uptime checks are sparse next to request traffic: at one check a minute, a
 * single failed check in an hour is already a 16x burn of a 99.9 % budget. A
 * level therefore also needs this many failures in its long window.
 */
export const MIN_FAILURES = 2;

/** Error rate divided by the allowed error rate; null without checks. */
export function burnRate(counts: WindowCounts, target: number): number | null {
  if (counts.total === 0) return null;
  return counts.failed / counts.total / (1 - target / 100);
}

/** The most urgent level whose rules all hold, or NONE. */
export function burnLevel(
  windows: Record<BurnWindow, WindowCounts>,
  target: number,
): SloAlertLevel {
  for (const rule of BURN_RULES) {
    const long = burnRate(windows[rule.long], target);
    const short = burnRate(windows[rule.short], target);
    if (
      long !== null &&
      short !== null &&
      long >= rule.rate &&
      short >= rule.rate &&
      windows[rule.long].failed >= MIN_FAILURES
    ) {
      return rule.level;
    }
  }
  return 'NONE';
}

/**
 * The error budget over the SLO window, in checks: how many may fail, and the
 * share of that still left (negative once the SLO is missed). With no checks
 * the whole budget is left.
 */
export function errorBudget(
  counts: WindowCounts,
  target: number,
): { allowedFailures: number; remainingPct: number } {
  const allowedFailures = counts.total * (1 - target / 100);
  if (allowedFailures === 0) return { allowedFailures: 0, remainingPct: 100 };
  const remainingPct = 100 * (1 - counts.failed / allowedFailures);
  return {
    allowedFailures: Math.round(allowedFailures * 100) / 100,
    remainingPct: Math.round(remainingPct * 100) / 100,
  };
}

const LEVEL_RANK: Record<SloAlertLevel, number> = { NONE: 0, TICKET: 1, PAGE: 2 };

/**
 * What to send when the level changes: escalations and the all-clear alert,
 * a step down from PAGE to TICKET stays quiet (the page already went out).
 */
export function sloAlertType(
  previous: SloAlertLevel,
  next: SloAlertLevel,
): 'slo.page' | 'slo.ticket' | 'slo.recovered' | null {
  if (LEVEL_RANK[next] > LEVEL_RANK[previous]) return next === 'PAGE' ? 'slo.page' : 'slo.ticket';
  if (next === 'NONE' && previous !== 'NONE') return 'slo.recovered';
  return null;
}
