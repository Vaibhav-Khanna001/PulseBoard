// Single source of truth for monitor enums. Plain const arrays (not TS enums)
// so the same values drive the DB enum, DTO validation and type checking.

// DEGRADED: up, but slower than the monitor's degraded threshold for several checks in a row.
// MAINTENANCE: inside a maintenance window; not checked, no incidents or alerts.
export const MONITOR_STATUSES = [
  'PENDING',
  'UP',
  'DEGRADED',
  'DOWN',
  'PAUSED',
  'MAINTENANCE',
] as const;
export type MonitorStatus = (typeof MONITOR_STATUSES)[number];

/**
 * What a monitor checks. The `url` field holds the target in the form each type needs:
 * HTTP, KEYWORD and JSON take an http(s) URL, TLS an https URL, TCP `host:port`,
 * DNS a hostname, and HEARTBEAT nothing (the monitored job calls PulseBoard instead).
 */
export const MONITOR_TYPES = ['HTTP', 'KEYWORD', 'JSON', 'TCP', 'DNS', 'TLS', 'HEARTBEAT'] as const;
export type MonitorType = (typeof MONITOR_TYPES)[number];

export const DNS_RECORD_TYPES = ['A', 'AAAA', 'CNAME', 'MX', 'NS', 'TXT'] as const;
export type DnsRecordType = (typeof DNS_RECORD_TYPES)[number];

export const MONITOR_METHODS = ['GET', 'HEAD'] as const;
export type MonitorMethod = (typeof MONITOR_METHODS)[number];

// Limits shared by the DTOs and the database CHECK constraints.
export const MONITOR_LIMITS = {
  // Up to a day, so heartbeat monitors can watch daily jobs.
  intervalSeconds: { min: 10, max: 86400, default: 60 },
  timeoutMs: { min: 1000, max: 30000, default: 5000 },
  failureThreshold: { min: 1, max: 10, default: 2 },
  expectedStatus: { min: 100, max: 599 },
  nameMaxLength: 100,
  groupMaxLength: 50,
  keywordMaxLength: 200,
  tlsMinDays: { min: 1, max: 365, default: 14 },
  degradedThresholdMs: { min: 50, max: 30000 },
} as const;
