import { burnLevel, burnRate, errorBudget, sloAlertType } from './slo.js';
import type { BurnWindow, WindowCounts } from './slo.js';

const quiet: Record<BurnWindow, WindowCounts> = {
  '5m': { total: 30, failed: 0 },
  '30m': { total: 180, failed: 0 },
  '1h': { total: 360, failed: 0 },
  '6h': { total: 2160, failed: 0 },
};

describe('burnRate', () => {
  it('is the error rate over the allowed error rate', () => {
    expect(burnRate({ total: 1000, failed: 1 }, 99.9)).toBeCloseTo(1);
    expect(burnRate({ total: 100, failed: 10 }, 99)).toBeCloseTo(10);
  });

  it('is null without checks', () => {
    expect(burnRate({ total: 0, failed: 0 }, 99.9)).toBeNull();
  });
});

describe('burnLevel', () => {
  it('is NONE while nothing fails', () => {
    expect(burnLevel(quiet, 99.9)).toBe('NONE');
  });

  it('pages on a fast burn in both the 1 h and the 5 m window', () => {
    // 10 % of checks failing against a 0.1 % allowance: a 100x burn.
    const windows = { ...quiet, '5m': { total: 30, failed: 3 }, '1h': { total: 360, failed: 36 } };
    expect(burnLevel(windows, 99.9)).toBe('PAGE');
  });

  it('does not page once the short window has recovered', () => {
    const windows = { ...quiet, '1h': { total: 360, failed: 36 } };
    expect(burnLevel(windows, 99.9)).toBe('NONE');
  });

  it('opens a ticket on a slow burn over 6 h and 30 m', () => {
    // 1 % failing against a 0.1 % allowance: 10x, below the 14.4x page rate.
    const windows = {
      ...quiet,
      '30m': { total: 180, failed: 2 },
      '1h': { total: 360, failed: 4 },
      '6h': { total: 2160, failed: 22 },
    };
    expect(burnLevel(windows, 99.9)).toBe('TICKET');
  });

  it('needs at least two failures in the long window, so one blip never pages', () => {
    const sparse = {
      '5m': { total: 5, failed: 1 },
      '30m': { total: 30, failed: 1 },
      '1h': { total: 60, failed: 1 },
      '6h': { total: 360, failed: 1 },
    };
    expect(burnRate(sparse['1h'], 99.9)).toBeGreaterThan(14.4);
    expect(burnLevel(sparse, 99.9)).toBe('NONE');
  });
});

describe('errorBudget', () => {
  it('counts allowed failures and the share left', () => {
    expect(errorBudget({ total: 43200, failed: 0 }, 99.9)).toEqual({
      allowedFailures: 43.2,
      remainingPct: 100,
    });
    expect(errorBudget({ total: 43200, failed: 11 }, 99.9).remainingPct).toBeCloseTo(74.54);
  });

  it('goes negative once the SLO is missed', () => {
    expect(errorBudget({ total: 1000, failed: 2 }, 99.9).remainingPct).toBe(-100);
  });

  it('is whole without checks', () => {
    expect(errorBudget({ total: 0, failed: 0 }, 99.9)).toEqual({
      allowedFailures: 0,
      remainingPct: 100,
    });
  });
});

describe('sloAlertType', () => {
  it('alerts on escalation and on recovery, but not on a step down to a ticket', () => {
    expect(sloAlertType('NONE', 'TICKET')).toBe('slo.ticket');
    expect(sloAlertType('NONE', 'PAGE')).toBe('slo.page');
    expect(sloAlertType('TICKET', 'PAGE')).toBe('slo.page');
    expect(sloAlertType('PAGE', 'TICKET')).toBeNull();
    expect(sloAlertType('PAGE', 'NONE')).toBe('slo.recovered');
    expect(sloAlertType('TICKET', 'NONE')).toBe('slo.recovered');
    expect(sloAlertType('NONE', 'NONE')).toBeNull();
  });
});
