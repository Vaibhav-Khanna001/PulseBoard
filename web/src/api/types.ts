// Mirrors the API contract (see /api/docs). Dates arrive as ISO strings.

export const MONITOR_STATUSES = ['PENDING', 'UP', 'DEGRADED', 'DOWN', 'PAUSED', 'MAINTENANCE'] as const
export type MonitorStatus = (typeof MONITOR_STATUSES)[number]

export const MONITOR_TYPES = ['HTTP', 'KEYWORD', 'JSON', 'TCP', 'DNS', 'TLS', 'HEARTBEAT'] as const
export type MonitorType = (typeof MONITOR_TYPES)[number]

export const DNS_RECORD_TYPES = ['A', 'AAAA', 'CNAME', 'MX', 'NS', 'TXT'] as const
export type DnsRecordType = (typeof DNS_RECORD_TYPES)[number]

export const MONITOR_METHODS = ['GET', 'HEAD'] as const
export type MonitorMethod = (typeof MONITOR_METHODS)[number]

export const STATS_RANGES = ['1h', '24h', '7d', '30d', '90d'] as const
/** Ranges the API serves from hourly roll-ups; their p95 is estimated from histograms. */
export const ROLLUP_RANGES: readonly StatsRange[] = ['30d', '90d']
export type StatsRange = (typeof STATS_RANGES)[number]

export type OverallStatus =
  | 'OPERATIONAL'
  | 'DEGRADED_PERFORMANCE'
  | 'UNDER_MAINTENANCE'
  | 'PARTIAL_OUTAGE'
  | 'MAJOR_OUTAGE'

export type SloAlertLevel = 'NONE' | 'TICKET' | 'PAGE'
export const BURN_WINDOWS = ['5m', '30m', '1h', '6h'] as const
export type BurnWindow = (typeof BURN_WINDOWS)[number]

/** GET /monitors/:id/slo */
export interface Slo {
  target: number
  windowDays: number
  totalChecks: number
  failedChecks: number
  uptimePct: number | null
  allowedFailures: number
  /** Negative once the SLO is missed. */
  budgetRemainingPct: number
  windows: { window: BurnWindow; totalChecks: number; failedChecks: number; burnRate: number | null }[]
  alertLevel: SloAlertLevel
}

export const CHANNEL_TYPES = ['slack', 'discord', 'teams', 'webhook', 'email'] as const
export type ChannelType = (typeof CHANNEL_TYPES)[number]

export const ALERT_EVENT_GROUPS = ['incident', 'degraded', 'slo'] as const
export type AlertEventGroup = (typeof ALERT_EVENT_GROUPS)[number]

/** A channel as a monitor lists it. */
export interface MonitorChannel {
  id: string
  name: string
  type: ChannelType
  events: AlertEventGroup[]
}

/** GET /channels: the target (it contains a secret) is write-only; targetHint says where it points. */
export interface Channel extends MonitorChannel {
  targetHint: string
  monitorCount: number
  createdAt: string
}

export interface ChannelInput {
  name: string
  type: ChannelType
  target: string
  events: AlertEventGroup[]
}

/** POST /channels: a webhook channel's signing secret is shown once, here. */
export interface CreatedChannel extends Channel {
  signingSecret: string | null
}

export interface Monitor {
  id: string
  name: string
  type: MonitorType
  /** The target: a URL, host:port (TCP) or a hostname (DNS); empty for HEARTBEAT. */
  url: string
  groupName: string | null
  keyword: string | null
  jsonPath: string | null
  jsonExpected: string | null
  dnsRecordType: DnsRecordType | null
  dnsExpected: string | null
  tlsMinDays: number | null
  certExpiresAt: string | null
  lastHeartbeatAt: string | null
  method: MonitorMethod
  intervalSeconds: number
  timeoutMs: number
  expectedStatus: number | null
  failureThreshold: number
  /** Successful checks slower than this make the monitor DEGRADED; null: never. */
  degradedThresholdMs: number | null
  /** Availability objective in percent over 30 days; null: no SLO. */
  sloTarget: number | null
  /** The burn-rate level last alerted on. */
  sloAlertLevel: SloAlertLevel
  isActive: boolean
  isPublic: boolean
  /** Where this monitor's alerts go. */
  channels: MonitorChannel[]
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
  p50Ms: number | null
  p95Ms: number | null
  p99Ms: number | null
  uptimePct: number
  checks: number
}

export interface MonitorStats {
  range: StatsRange
  totalChecks: number
  uptimePct: number | null
  avgMs: number | null
  p50Ms: number | null
  p95Ms: number | null
  p99Ms: number | null
  series: SeriesPoint[]
}

export const INCIDENT_UPDATE_STATUSES = ['INVESTIGATING', 'IDENTIFIED', 'MONITORING', 'RESOLVED'] as const
export type IncidentUpdateStatus = (typeof INCIDENT_UPDATE_STATUSES)[number]

/** A message the team posted on an incident. */
export interface IncidentUpdate {
  id: string
  incidentId: string
  status: IncidentUpdateStatus
  message: string
  createdAt: string
}

export interface Incident {
  id: string
  startedAt: string
  resolvedAt: string | null
  cause: string
  durationSeconds: number
  /** Oldest first. */
  updates: IncidentUpdate[]
}

/** GET /status/incidents: what the public sees of an incident (no cause). */
export interface PublicIncident {
  id: string
  monitorName: string
  groupName: string | null
  startedAt: string
  resolvedAt: string | null
  durationSeconds: number
  updates: IncidentUpdate[]
}

export interface IncidentHistory {
  incidents: PublicIncident[]
  /** Pass as `before` for the next page; null on the last page. */
  nextBefore: string | null
}

/** GET /maintenance */
export interface MaintenanceWindow {
  id: string
  title: string
  startsAt: string
  endsAt: string
  monitors: { id: string; name: string }[]
  createdAt: string
}

export interface MaintenanceInput {
  title: string
  startsAt: string
  endsAt: string
  monitorIds: string[]
}

/** A maintenance window on the status page: public services only. */
export interface StatusMaintenance {
  id: string
  title: string
  startsAt: string
  endsAt: string
  services: string[]
}

export interface StatusPageMonitor {
  id: string
  name: string
  groupName: string | null
  status: MonitorStatus
  uptime24h: number | null
  recent: boolean[]
  uptime90d: number | null
  /** The last 90 UTC days, oldest first; today last. */
  days: DailyUptime[]
}

export interface DailyUptime {
  /** UTC day, YYYY-MM-DD. */
  date: string
  uptimePct: number | null
}

export interface StatusPage {
  overall: OverallStatus
  updatedAt: string
  /** By group, then name; ungrouped last. */
  monitors: StatusPageMonitor[]
  /** In progress or scheduled, soonest first. */
  maintenance: StatusMaintenance[]
}

export interface MonitorInput {
  name: string
  type: MonitorType
  url: string
  groupName: string | null
  keyword?: string
  jsonPath?: string
  jsonExpected?: string
  dnsRecordType?: DnsRecordType
  dnsExpected?: string | null
  tlsMinDays?: number
  method: MonitorMethod
  intervalSeconds: number
  timeoutMs: number
  failureThreshold: number
  expectedStatus: number | null
  degradedThresholdMs: number | null
  sloTarget: number | null
  isPublic: boolean
  /** Omit to keep the linked channels. */
  channelIds?: string[]
}

/** POST /channels/:id/test */
export interface AlertDelivery {
  delivered: boolean
  channel: ChannelType
  statusCode: number | null
  error: string | null
  attempts: number
}

export type MonitorUpdate = Partial<MonitorInput> & { isActive?: boolean }

export interface AuthInfo {
  /** False when the server has no ADMIN_PASSWORD: anyone can make changes. */
  required: boolean
}

export const ROLES = ['VIEWER', 'EDITOR', 'OWNER'] as const
/** Viewers see internal pages, editors change monitors and alerts, owners also manage people. */
export type Role = (typeof ROLES)[number]

export interface AuthUser {
  id: string
  email: string
  name: string
  role: Role
}

export interface LoginResult {
  token: string
  expiresAt: string
  user: AuthUser
}

export interface TeamMember extends AuthUser {
  createdAt: string
  lastLoginAt: string | null
}

export interface Invite {
  id: string
  email: string
  role: Role
  expiresAt: string
  createdAt: string
  invitedBy: string | null
}

/** Only the response to creating an invite carries its token; the link is /invite/<token>. */
export interface CreatedInvite extends Invite {
  token: string
}

export interface InvitePreview {
  email: string
  role: Role
  expiresAt: string
}

export interface AuditEvent {
  id: string
  at: string
  actorId: string | null
  actorName: string | null
  actorEmail: string | null
  /** e.g. monitor.created, user.role_changed */
  action: string
  targetId: string | null
  targetName: string | null
  detail: string | null
}

/** GET /monitors/:id/heartbeat (admin only): the URL the monitored job calls. */
export interface HeartbeatInfo {
  token: string
  path: string
}
