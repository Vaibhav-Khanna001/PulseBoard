import { HISTOGRAM_SIZE, HISTOGRAM_SQL, histogramQuantile } from './rollups.js';

const counts = (entries: Record<number, number>) =>
  Array.from({ length: HISTOGRAM_SIZE }, (_, i) => entries[i] ?? 0);

describe('histogramQuantile', () => {
  it('returns null without samples', () => {
    expect(histogramQuantile(counts({}), 0.95)).toBeNull();
  });

  it('interpolates inside the bucket where the quantile falls', () => {
    // 100 checks in [100, 200): p50 is halfway, p95 near the top.
    expect(histogramQuantile(counts({ 3: 100 }), 0.5)).toBe(150);
    expect(histogramQuantile(counts({ 3: 100 }), 0.95)).toBe(195);
  });

  it('skips to the bucket holding the tail', () => {
    // 90 fast checks under 25 ms, 10 slow ones in [1000, 1500).
    const c = counts({ 0: 90, 8: 10 });
    expect(histogramQuantile(c, 0.5)).toBeLessThan(25);
    expect(histogramQuantile(c, 0.95)).toBe(1250);
    expect(histogramQuantile(c, 0.99)).toBe(1450);
  });

  it('bounds the overflow bucket by the longest timeout', () => {
    expect(histogramQuantile(counts({ 13: 4 }), 1)).toBe(30000);
  });
});

describe('HISTOGRAM_SQL', () => {
  it('has one FILTER per bucket and no placeholders', () => {
    expect(HISTOGRAM_SQL.match(/FILTER/g)).toHaveLength(HISTOGRAM_SIZE);
    expect(HISTOGRAM_SQL).not.toContain('$');
  });
});
