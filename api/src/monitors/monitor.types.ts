// Single source of truth for monitor enums. Plain const arrays (not TS enums)
// so the same values drive the DB enum, DTO validation and type checking.

export const MONITOR_STATUSES = ['PENDING', 'UP', 'DOWN', 'PAUSED'] as const;
export type MonitorStatus = (typeof MONITOR_STATUSES)[number];

export const MONITOR_METHODS = ['GET', 'HEAD'] as const;
export type MonitorMethod = (typeof MONITOR_METHODS)[number];

// Limits shared by the DTOs and the database CHECK constraints.
export const MONITOR_LIMITS = {
  intervalSeconds: { min: 10, max: 3600, default: 60 },
  timeoutMs: { min: 1000, max: 30000, default: 5000 },
  failureThreshold: { min: 1, max: 10, default: 2 },
  expectedStatus: { min: 100, max: 599 },
  nameMaxLength: 100,
} as const;
