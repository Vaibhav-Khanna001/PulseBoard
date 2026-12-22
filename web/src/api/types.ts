// Mirrors the API contract (see /api/docs). Dates arrive as ISO strings.

export const MONITOR_STATUSES = ['PENDING', 'UP', 'DOWN', 'PAUSED'] as const
export type MonitorStatus = (typeof MONITOR_STATUSES)[number]

export const MONITOR_METHODS = ['GET', 'HEAD'] as const
export type MonitorMethod = (typeof MONITOR_METHODS)[number]

export const STATS_RANGES = ['1h', '24h', '7d'] as const
export type StatsRange = (typeof STATS_RANGES)[number]

export type OverallStatus = 'OPERATIONAL' | 'PARTIAL_OUTAGE' | 'MAJOR_OUTAGE'

/** Which kind of webhook receives a monitor's alerts. */
export type AlertChannel = 'slack' | 'discord' | 'webhook'

export interface Monitor {
  id: string
  name: string
  url: string
  method: MonitorMethod
  intervalSeconds: number
  timeoutMs: number
  expectedStatus: number | null
  failureThreshold: number
  isActive: boolean
  isPublic: boolean
  /** The webhook URL itself is write-only (it contains a secret); this says where alerts go. */
  alertChannel: AlertChannel | null
  status: MonitorStatus
  consecutiveFailures: number
  nextCheckAt: string
  lastCheckedAt: string | null
  lastResponseTimeMs: number | null
  createdAt: string
  updatedAt: string
}

/** GET /monitors adds 24h uptime and the last 30 results (oldest first). */
export interface MonitorListItem extends Monitor {
  uptime24h: number | null
  recent: boolean[]
}

export interface CheckResult {
  id: string
  monitorId: string
  checkedAt: string
  isUp: boolean
  statusCode: number | null
  responseTimeMs: number | null
  error: string | null
}

export interface SeriesPoint {
  bucket: string
  /** Average latency of the successful checks in the bucket; null if none succeeded. */
  avgMs: number | null
  uptimePct: number
  checks: number
}

export interface MonitorStats {
  range: StatsRange
  totalChecks: number
  uptimePct: number | null
  avgMs: number | null
  p95Ms: number | null
  series: SeriesPoint[]
}

export interface Incident {
  id: string
  startedAt: string
  resolvedAt: string | null
  cause: string
  durationSeconds: number
}

export interface StatusPageMonitor {
  id: string
  name: string
  status: MonitorStatus
  uptime24h: number | null
  recent: boolean[]
}

export interface StatusPage {
  overall: OverallStatus
  updatedAt: string
  monitors: StatusPageMonitor[]
}

export interface MonitorInput {
  name: string
  url: string
  method: MonitorMethod
  intervalSeconds: number
  timeoutMs: number
  failureThreshold: number
  expectedStatus: number | null
  isPublic: boolean
  /** Omit to keep the saved webhook; null removes it. */
  webhookUrl?: string | null
}

/** POST /monitors/:id/alerts/test */
export interface AlertDelivery {
  delivered: boolean
  channel: AlertChannel
  statusCode: number | null
  error: string | null
  attempts: number
}

export type MonitorUpdate = Partial<MonitorInput> & { isActive?: boolean }

export interface AuthInfo {
  /** False when the server has no ADMIN_PASSWORD: anyone can make changes. */
  required: boolean
}

export interface LoginResult {
  token: string
  expiresAt: string
}
