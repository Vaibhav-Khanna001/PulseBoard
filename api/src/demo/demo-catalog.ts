import type { Monitor } from '../monitors/monitor.entity.js';

export type DemoMonitor = Partial<Monitor> & Pick<Monitor, 'name'>;

/** The heartbeat monitor that DemoHeartbeatService keeps alive (with planned gaps). */
export const DEMO_HEARTBEAT_NAME = 'Order sync job (demo)';

/**
 * What demo mode monitors: simulated services on this API (so incidents happen
 * without breaking anything real), plus real public services of every check type.
 * Intervals are long enough to be polite to the real ones.
 */
export function demoCatalog(self: string): DemoMonitor[] {
  const acme = 'Acme platform (simulated)';
  const devtools = 'Developer tools';
  const internet = 'Internet infrastructure';
  return [
    // Simulated services
    // SLOs: Auth meets its target, Payments (30 % errors) burns through its budget.
    {
      name: 'Auth API (demo)',
      groupName: acme,
      url: `${self}/auth`,
      intervalSeconds: 30,
      sloTarget: 99.9,
    },
    {
      name: 'Payments API (demo)',
      groupName: acme,
      url: `${self}/flaky`,
      intervalSeconds: 10,
      sloTarget: 99,
    },
    {
      name: 'Search API (demo)',
      groupName: acme,
      url: `${self}/search`,
      intervalSeconds: 30,
      degradedThresholdMs: 1000,
      sloTarget: 99.5,
    },
    {
      name: 'Inventory service (demo)',
      groupName: acme,
      type: 'JSON',
      url: `${self}/inventory`,
      jsonPath: 'status',
      jsonExpected: 'ok',
      intervalSeconds: 30,
    },
    { name: DEMO_HEARTBEAT_NAME, groupName: acme, type: 'HEARTBEAT', url: '', intervalSeconds: 60 },
    {
      name: 'Legacy reports (demo)',
      groupName: acme,
      url: `${self}/down`,
      intervalSeconds: 30,
      isPublic: false,
    },

    // Real deployments the owner's portfolio reports on (it reads only this group).
    {
      name: 'QueueZero',
      groupName: 'Live demos',
      url: 'https://queuezero-web.onrender.com',
      intervalSeconds: 600,
    },
    {
      name: 'Portfolio',
      groupName: 'Live demos',
      url: 'https://vaibhav-khanna-portfolio.onrender.com',
      intervalSeconds: 600,
    },

    // Real developer services
    {
      name: 'GitHub',
      groupName: devtools,
      url: 'https://github.com',
      intervalSeconds: 60,
      sloTarget: 99.9,
    },
    {
      name: 'GitHub status',
      groupName: devtools,
      type: 'JSON',
      url: 'https://www.githubstatus.com/api/v2/status.json',
      jsonPath: 'status.indicator',
      jsonExpected: 'none',
      intervalSeconds: 300,
    },
    {
      name: 'npm registry',
      groupName: devtools,
      url: 'https://registry.npmjs.org/-/ping',
      intervalSeconds: 120,
    },
    {
      name: 'npm status',
      groupName: devtools,
      type: 'JSON',
      url: 'https://status.npmjs.org/api/v2/status.json',
      jsonPath: 'status.indicator',
      jsonExpected: 'none',
      intervalSeconds: 300,
    },
    {
      name: 'PyPI',
      groupName: devtools,
      url: 'https://pypi.org',
      method: 'HEAD',
      intervalSeconds: 120,
    },
    {
      name: 'Docker Hub',
      groupName: devtools,
      url: 'https://hub.docker.com',
      method: 'HEAD',
      intervalSeconds: 120,
    },

    // Real internet infrastructure
    {
      name: 'Wikipedia',
      groupName: internet,
      url: 'https://www.wikipedia.org',
      intervalSeconds: 60,
    },
    {
      name: 'Cloudflare edge',
      groupName: internet,
      type: 'KEYWORD',
      url: 'https://www.cloudflare.com/cdn-cgi/trace',
      keyword: 'h=www.cloudflare.com',
      intervalSeconds: 60,
    },
    {
      name: 'Cloudflare status',
      groupName: internet,
      type: 'JSON',
      url: 'https://www.cloudflarestatus.com/api/v2/status.json',
      jsonPath: 'status.indicator',
      jsonExpected: 'none',
      intervalSeconds: 300,
    },
    {
      name: 'Cloudflare DNS (1.1.1.1)',
      groupName: internet,
      type: 'TCP',
      url: '1.1.1.1:53',
      intervalSeconds: 60,
    },
    {
      name: 'Google DNS (8.8.8.8)',
      groupName: internet,
      type: 'TCP',
      url: '8.8.8.8:53',
      intervalSeconds: 60,
    },
    {
      name: 'github.com resolves',
      groupName: internet,
      type: 'DNS',
      url: 'github.com',
      dnsRecordType: 'A',
      intervalSeconds: 120,
    },
    {
      name: 'gmail.com mail servers',
      groupName: internet,
      type: 'DNS',
      url: 'gmail.com',
      dnsRecordType: 'MX',
      intervalSeconds: 300,
    },
    {
      name: 'github.com certificate',
      groupName: internet,
      type: 'TLS',
      url: 'https://github.com',
      tlsMinDays: 14,
      intervalSeconds: 3600,
    },
    {
      name: 'wikipedia.org certificate',
      groupName: internet,
      type: 'TLS',
      url: 'https://www.wikipedia.org',
      tlsMinDays: 14,
      intervalSeconds: 3600,
    },
  ];
}
