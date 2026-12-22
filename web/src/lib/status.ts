import type { IncidentUpdateStatus, MonitorStatus } from '../api/types.ts'

export const STATUS_LABEL: Record<MonitorStatus, string> = {
  UP: 'Up',
  DEGRADED: 'Degraded',
  DOWN: 'Down',
  PENDING: 'Pending',
  PAUSED: 'Paused',
  MAINTENANCE: 'Maintenance',
}

/** Tailwind background class per status. Always shown next to STATUS_LABEL, never alone. */
export const STATUS_DOT: Record<MonitorStatus, string> = {
  UP: 'bg-up',
  DEGRADED: 'bg-warning',
  DOWN: 'bg-down',
  PENDING: 'bg-pending',
  PAUSED: 'bg-ink-muted',
  MAINTENANCE: 'bg-maintenance',
}

export const UPDATE_LABEL: Record<IncidentUpdateStatus, string> = {
  INVESTIGATING: 'Investigating',
  IDENTIFIED: 'Identified',
  MONITORING: 'Monitoring',
  RESOLVED: 'Resolved',
}
