import { overallStatus } from './stats.service.js';

describe('overallStatus', () => {
  it('is operational when nothing is down', () => {
    expect(overallStatus(['UP', 'UP', 'PENDING'])).toBe('OPERATIONAL');
  });

  it('is operational when there is nothing to show', () => {
    expect(overallStatus([])).toBe('OPERATIONAL');
  });

  it('is a partial outage when some monitors are down', () => {
    expect(overallStatus(['UP', 'DOWN', 'UP'])).toBe('PARTIAL_OUTAGE');
  });

  it('is a major outage when every monitor is down', () => {
    expect(overallStatus(['DOWN', 'DOWN'])).toBe('MAJOR_OUTAGE');
  });
});
