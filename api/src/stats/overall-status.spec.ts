import { overallStatus } from './stats.service.js';

describe('overallStatus', () => {
  it('is operational when nothing is down', () => {
    expect(overallStatus(['UP', 'UP', 'PENDING'])).toBe('OPERATIONAL');
  });

  it('is operational when there is nothing to show', () => {
    expect(overallStatus([])).toBe('OPERATIONAL');
  });

  it('is degraded performance when something is slow but nothing is down', () => {
    expect(overallStatus(['UP', 'DEGRADED'])).toBe('DEGRADED_PERFORMANCE');
    expect(overallStatus(['DEGRADED', 'DOWN'])).toBe('PARTIAL_OUTAGE');
  });

  it('is a partial outage when some monitors are down', () => {
    expect(overallStatus(['UP', 'DOWN', 'UP'])).toBe('PARTIAL_OUTAGE');
  });

  it('is a major outage when every monitor is down', () => {
    expect(overallStatus(['DOWN', 'DOWN'])).toBe('MAJOR_OUTAGE');
  });

  it('is under maintenance when nothing outside a maintenance window is down or slow', () => {
    expect(overallStatus(['UP', 'MAINTENANCE'])).toBe('UNDER_MAINTENANCE');
    expect(overallStatus(['MAINTENANCE'])).toBe('UNDER_MAINTENANCE');
    expect(overallStatus(['DEGRADED', 'MAINTENANCE'])).toBe('DEGRADED_PERFORMANCE');
  });

  it('leaves monitors in maintenance out of the outage count', () => {
    expect(overallStatus(['DOWN', 'MAINTENANCE'])).toBe('MAJOR_OUTAGE');
    expect(overallStatus(['DOWN', 'UP', 'MAINTENANCE'])).toBe('PARTIAL_OUTAGE');
  });
});
