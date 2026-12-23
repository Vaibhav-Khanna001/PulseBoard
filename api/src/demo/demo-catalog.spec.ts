import { applyTypeDefaults, monitorConfigErrors } from '../monitors/monitor-config.js';
import { Monitor } from '../monitors/monitor.entity.js';
import { MONITOR_TYPES } from '../monitors/monitor.types.js';
import { demoCatalog } from './demo-catalog.js';
import { DemoHeartbeatService } from './demo-heartbeat.service.js';

describe('demo catalog', () => {
  const catalog = demoCatalog('http://localhost:3000/api/demo');

  it('passes the same validation as monitors created through the API', () => {
    for (const entry of catalog) {
      const m = Object.assign(new Monitor(), { type: 'HTTP', ...entry });
      applyTypeDefaults(m);
      expect({ name: m.name, errors: monitorConfigErrors(m) }).toEqual({
        name: m.name,
        errors: [],
      });
    }
  });

  it('has unique names (the seed matches on them) and covers every check type', () => {
    expect(new Set(catalog.map((m) => m.name)).size).toBe(catalog.length);
    expect(new Set(catalog.map((m) => m.type ?? 'HTTP'))).toEqual(new Set(MONITOR_TYPES));
    expect(catalog.length).toBeGreaterThanOrEqual(20);
  });

  it('lists the real live demos, public and checked at a polite interval', () => {
    const live = catalog.filter((m) => m.groupName === 'Live demos');
    expect(live.map((m) => [m.name, m.url])).toEqual([
      ['QueueZero', 'https://queuezero-web.onrender.com'],
      ['Portfolio', 'https://vaibhav-khanna-portfolio.onrender.com'],
    ]);
    for (const m of live) {
      expect(m.isPublic ?? true).toBe(true);
      expect(m.intervalSeconds).toBeGreaterThanOrEqual(600);
    }
  });
});

describe('demo heartbeat job', () => {
  it('misses its pings for the first 3 minutes of every half hour', () => {
    expect(DemoHeartbeatService.isOutage(new Date('2027-01-01T10:01:00Z'))).toBe(true);
    expect(DemoHeartbeatService.isOutage(new Date('2027-01-01T10:32:59Z'))).toBe(true);
    expect(DemoHeartbeatService.isOutage(new Date('2027-01-01T10:03:00Z'))).toBe(false);
    expect(DemoHeartbeatService.isOutage(new Date('2027-01-01T10:45:00Z'))).toBe(false);
  });
});
