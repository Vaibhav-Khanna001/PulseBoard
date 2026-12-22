import { Fragment, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { ApiError, errorMessage } from '../api/client.ts'
import {
  useCanEdit,
  useCheckNow,
  useDeleteIncidentUpdate,
  useChecks,
  useDeleteMonitor,
  useHeartbeat,
  useIncidents,
  useMonitor,
  usePostIncidentUpdate,
  useSendTestAlert,
  useSlo,
  useStats,
  useUpdateMonitor,
} from '../api/hooks.ts'
import {
  INCIDENT_UPDATE_STATUSES,
  ROLLUP_RANGES,
  STATS_RANGES,
  type IncidentUpdateStatus,
  type Monitor,
  type SloAlertLevel,
  type StatsRange,
} from '../api/types.ts'
import { IncidentTimeline } from '../components/IncidentTimeline.tsx'
import { LatencyChart } from '../components/LatencyChart.tsx'
import { MonitorForm } from '../components/MonitorForm.tsx'
import { EmptyState, ErrorPanel, Skeleton } from '../components/QueryState.tsx'
import { StatTile } from '../components/StatTile.tsx'
import { StatusBadge, StatusDot } from '../components/StatusBadge.tsx'
import {
  alertChannelLabel,
  describeTarget,
  formatDateTime,
  formatDuration,
  formatInterval,
  formatMs,
  formatPct,
  formatTime,
  timeAgo,
} from '../lib/format.ts'
import { UPDATE_LABEL } from '../lib/status.ts'
import { dangerButton, inputClass, primaryButton, secondaryButton } from '../lib/styles.ts'
import { useNow } from '../lib/useNow.ts'
import { NotFoundPage } from './NotFoundPage.tsx'

function isRange(value: string | null): value is StatsRange {
  return STATS_RANGES.some((r) => r === value)
}

export function MonitorDetailPage() {
  const { id = '' } = useParams()
  const monitor = useMonitor(id)

  if (monitor.isPending) return <DetailSkeleton />
  if (monitor.error instanceof ApiError && monitor.error.isClientError) {
    return <NotFoundPage title="Monitor not found" />
  }
  if (!monitor.data) {
    return <ErrorPanel title="Could not load this monitor" error={monitor.error} onRetry={() => void monitor.refetch()} />
  }
  return <MonitorDetail monitor={monitor.data} stale={monitor.isError} />
}

function MonitorDetail({ monitor, stale }: { monitor: Monitor; stale: boolean }) {
  const [searchParams, setSearchParams] = useSearchParams()
  const rangeParam = searchParams.get('range')
  const range: StatsRange = isRange(rangeParam) ? rangeParam : '1h'
  const now = useNow()

  return (
    <div className="space-y-6">
      <title>{`${monitor.name} · PulseBoard`}</title>
      <Link to="/" className="text-sm text-ink-muted hover:text-ink">
        ← All monitors
      </Link>

      <Header monitor={monitor} now={now} />
      {stale && <ErrorPanel title="Showing the last data received" error={new Error("Can't reach the PulseBoard API right now.")} />}

      {monitor.status === 'PAUSED' && (
        <p className="rounded-xl border border-warning/50 bg-warning/10 px-4 py-3 text-sm">
          <strong className="font-medium">Monitoring is paused.</strong> No checks run and no incidents open until you
          resume it.
        </p>
      )}

      <div className="flex items-center justify-between gap-4">
        <h2 className="font-semibold">Performance</h2>
        <RangeTabs value={range} onChange={(r) => setSearchParams({ range: r }, { replace: true })} />
      </div>

      <StatsSection id={monitor.id} range={range} now={now} />
      {monitor.sloTarget !== null && <SloSection id={monitor.id} />}

      <IncidentsSection id={monitor.id} now={now} />
      <ChecksSection id={monitor.id} />
      {monitor.isPublic && monitor.isActive && <BadgeSection monitor={monitor} />}
    </div>
  )
}

const HTTP_STATUS_TYPES: Monitor['type'][] = ['HTTP', 'KEYWORD', 'JSON']

/** The settings line under the title: only what applies to this monitor's type. */
function monitorDetails(m: Monitor, now: number): string[] {
  const failures = `${m.failureThreshold} ${m.failureThreshold === 1 ? 'failure' : 'failures'}`
  const details = [
    m.type === 'HEARTBEAT'
      ? `expected every ${formatInterval(m.intervalSeconds)}, last ping ${timeAgo(m.lastHeartbeatAt, now)}`
      : `every ${formatInterval(m.intervalSeconds)}, timeout ${formatMs(m.timeoutMs)}`,
    `down after ${failures}`,
  ]
  if (m.degradedThresholdMs !== null) details.push(`degraded above ${formatMs(m.degradedThresholdMs)}`)
  if (HTTP_STATUS_TYPES.includes(m.type)) details.push(`expects ${m.expectedStatus ?? 'any status below 400'}`)
  if (m.type === 'KEYWORD' && m.keyword) details.push(`body contains "${m.keyword}"`)
  if (m.type === 'JSON' && m.jsonPath) details.push(`${m.jsonPath} must be "${m.jsonExpected ?? ''}"`)
  if (m.type === 'DNS' && m.dnsExpected) details.push(`answer must include ${m.dnsExpected}`)
  if (m.type === 'TLS') {
    details.push(`down under ${m.tlsMinDays ?? 14} days left`)
    if (m.certExpiresAt) {
      const days = Math.floor((new Date(m.certExpiresAt).getTime() - now) / 86_400_000)
      details.push(`certificate expires in ${days} ${days === 1 ? 'day' : 'days'} (${formatDateTime(m.certExpiresAt)})`)
    }
  }
  details.push(
    m.isPublic ? 'public' : 'private',
    m.alertChannel ? `alerts to ${alertChannelLabel(m.alertChannel)}` : 'no alerts',
    `last checked ${timeAgo(m.lastCheckedAt, now)}`,
  )
  return details.map((d, i) => (i === 0 ? d[0].toUpperCase() + d.slice(1) : d))
}

/** Admin only: the URL a cron job or worker calls to say it is still alive. */
function HeartbeatPanel({ monitorId }: { monitorId: string }) {
  const heartbeat = useHeartbeat(monitorId, true)
  const url = heartbeat.data ? `${window.location.origin}${heartbeat.data.path}` : null
  return (
    <div className="mt-4 rounded-lg bg-page px-3 py-2 text-sm">
      <p className="font-medium">Ping URL</p>
      {heartbeat.isError ? (
        <p role="alert" className="mt-1">{errorMessage(heartbeat.error)}</p>
      ) : url === null ? (
        <p className="mt-1 text-ink-muted">Loading…</p>
      ) : (
        <>
          <p className="mt-1 text-ink-muted">Call it from your job after each successful run. Keep it secret: anyone with it can send pings.</p>
          <code className="mt-2 block overflow-x-auto whitespace-nowrap rounded bg-surface px-2 py-1 text-xs" data-testid="heartbeat-url">
            curl -fsS -X POST {url}
          </code>
        </>
      )}
    </div>
  )
}

function Header({ monitor, now }: { monitor: Monitor; now: number }) {
  const navigate = useNavigate()
  const [editing, setEditing] = useState(false)
  const checkNow = useCheckNow(monitor.id)
  const update = useUpdateMonitor(monitor.id)
  const remove = useDeleteMonitor()
  const testAlert = useSendTestAlert(monitor.id)
  const canEdit = useCanEdit()
  const lastCheck = checkNow.data
  const delivery = testAlert.data

  const onDelete = () => {
    const ok = window.confirm(`Delete "${monitor.name}"? Its check history and incidents are deleted too.`)
    if (ok) remove.mutate(monitor.id, { onSuccess: () => void navigate('/', { replace: true }) })
  }

  const actionError = checkNow.error ?? update.error ?? remove.error ?? testAlert.error

  return (
    <section className="rounded-xl border border-black/10 bg-surface p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold tracking-tight">{monitor.name}</h1>
            <StatusBadge status={monitor.status} />
          </div>
          {/^https?:\/\//.test(monitor.url) ? (
            <a
              href={monitor.url}
              target="_blank"
              rel="noreferrer"
              className="mt-1 block truncate text-sm text-ink-muted underline-offset-4 hover:text-ink hover:underline"
            >
              {monitor.type === 'HTTP' ? `${monitor.method} ${monitor.url}` : `${describeTarget(monitor)}: ${monitor.url}`}
            </a>
          ) : (
            <p className="mt-1 truncate text-sm text-ink-muted">{describeTarget(monitor)}</p>
          )}
          <p className="mt-2 text-sm text-ink-muted">{monitorDetails(monitor, now).join(' · ')}</p>
        </div>

        {canEdit && (
          <div className="flex flex-wrap gap-2">
            <button type="button" className={primaryButton} disabled={checkNow.isPending} onClick={() => checkNow.mutate()}>
              {checkNow.isPending ? 'Checking…' : 'Check now'}
            </button>
            <button
              type="button"
              className={secondaryButton}
              disabled={update.isPending}
              onClick={() => update.mutate({ isActive: !monitor.isActive })}
            >
              {monitor.isActive ? 'Pause' : 'Resume'}
            </button>
            {monitor.alertChannel && (
              <button
                type="button"
                className={secondaryButton}
                disabled={testAlert.isPending}
                onClick={() => testAlert.mutate()}
              >
                {testAlert.isPending ? 'Sending…' : 'Send test alert'}
              </button>
            )}
            <button type="button" className={secondaryButton} onClick={() => setEditing(true)}>
              Edit
            </button>
            <button type="button" className={dangerButton} disabled={remove.isPending} onClick={onDelete}>
              Delete
            </button>
          </div>
        )}
      </div>

      {lastCheck && !checkNow.isPending && (
        <p role="status" className="mt-4 flex items-center gap-2 rounded-lg bg-page px-3 py-2 text-sm">
          <StatusDot status={lastCheck.isUp ? 'UP' : 'DOWN'} />
          Checked just now: <strong className="font-medium">{lastCheck.isUp ? 'Up' : 'Down'}</strong>
          {lastCheck.statusCode !== null && ` · HTTP ${lastCheck.statusCode}`}
          {lastCheck.responseTimeMs !== null && ` · ${formatMs(lastCheck.responseTimeMs)}`}
          {lastCheck.error && !lastCheck.isUp && ` · ${lastCheck.error}`}
        </p>
      )}
      {delivery && !testAlert.isPending && (
        <p role="status" className="mt-4 flex items-center gap-2 rounded-lg bg-page px-3 py-2 text-sm">
          <StatusDot status={delivery.delivered ? 'UP' : 'DOWN'} />
          {delivery.delivered ? (
            <>
              Test alert delivered to {alertChannelLabel(delivery.channel)}
              {delivery.statusCode !== null && ` · HTTP ${delivery.statusCode}`}
            </>
          ) : (
            <>
              Test alert failed after {delivery.attempts} {delivery.attempts === 1 ? 'attempt' : 'attempts'}:{' '}
              {delivery.error}
            </>
          )}
        </p>
      )}
      {actionError && (
        <p role="alert" className="mt-4 rounded-lg border border-down/30 bg-down/5 px-3 py-2 text-sm">
          {errorMessage(actionError)}
        </p>
      )}

      {monitor.type === 'HEARTBEAT' && canEdit && <HeartbeatPanel monitorId={monitor.id} />}

      {editing && canEdit && <MonitorForm monitor={monitor} onClose={() => setEditing(false)} />}
    </section>
  )
}

function RangeTabs({ value, onChange }: { value: StatsRange; onChange: (range: StatsRange) => void }) {
  return (
    <div role="group" aria-label="Time range" className="inline-flex rounded-lg border border-black/10 bg-surface p-0.5">
      {STATS_RANGES.map((r) => (
        <button
          key={r}
          type="button"
          aria-pressed={r === value}
          onClick={() => onChange(r)}
          className={`rounded-md px-3 py-1 text-sm font-medium ${
            r === value ? 'bg-ink text-white' : 'text-ink-muted hover:text-ink'
          }`}
        >
          {r}
        </button>
      ))}
    </div>
  )
}

function StatsSection({ id, range, now }: { id: string; range: StatsRange; now: number }) {
  const stats = useStats(id, range)

  if (stats.isPending) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} className="h-[94px]" />
          ))}
        </div>
        <Skeleton className="h-[300px]" />
      </div>
    )
  }
  if (!stats.data) return <ErrorPanel title="Could not load statistics" error={stats.error} />

  const s = stats.data
  return (
    <div className={`space-y-4 transition-opacity ${stats.isPlaceholderData ? 'opacity-60' : ''}`} aria-busy={stats.isPlaceholderData}>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
        <StatTile label="Uptime" value={formatPct(s.uptimePct)} hint={`last ${s.range}`} />
        <StatTile label="Avg response" value={formatMs(s.avgMs)} hint="successful checks" />
        <StatTile label="P50 response" value={formatMs(s.p50Ms)} hint={percentileHint(s.range, 'half')} />
        <StatTile label="P95 response" value={formatMs(s.p95Ms)} hint={percentileHint(s.range, '95%')} />
        <StatTile label="P99 response" value={formatMs(s.p99Ms)} hint={percentileHint(s.range, '99%')} />
        <StatTile label="Checks" value={s.totalChecks.toLocaleString()} hint={`last ${s.range}`} />
      </div>
      <Card
        title="Response time"
        subtitle="Percentiles of successful checks. A gap means no check succeeded in that period, or none ran."
      >
        {s.series.length === 0 ? (
          <EmptyState title="No checks in this range yet" />
        ) : (
          <LatencyChart series={s.series} range={s.range} now={now} />
        )}
      </Card>
    </div>
  )
}

const ALERT_LEVEL: Record<SloAlertLevel, { label: string; dot: string; hint: string }> = {
  NONE: { label: 'No alert', dot: 'bg-up', hint: 'burning at a sustainable rate' },
  TICKET: { label: 'Ticket', dot: 'bg-warning', hint: '6x burn over 6 h and 30 m' },
  PAGE: { label: 'Page', dot: 'bg-down', hint: '14.4x burn over 1 h and 5 m' },
}

/** The error budget: how many failures the SLO allows over 30 days, and how fast they are being spent. */
function SloSection({ id }: { id: string }) {
  const slo = useSlo(id)
  if (slo.isPending) return <Skeleton className="h-[260px]" />
  if (!slo.data) return <ErrorPanel title="Could not load the error budget" error={slo.error} />

  const d = slo.data
  const left = d.budgetRemainingPct
  const level = ALERT_LEVEL[d.alertLevel]
  const meter = left > 25 ? 'bg-up' : left > 0 ? 'bg-warning' : 'bg-down'
  return (
    <Card
      title="Error budget"
      subtitle={`SLO: ${d.target}% of checks succeed over ${d.windowDays} days. The budget is the failures that target allows.`}
    >
      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <p className="text-sm text-ink-muted">Budget left</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums tracking-tight" data-testid="budget-left">
            {Math.max(0, left).toLocaleString(undefined, { maximumFractionDigits: 1 })}%
          </p>
          <div
            role="meter"
            aria-label="Error budget left"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.max(0, Math.min(100, left))}
            className="mt-2 h-2 overflow-hidden rounded-full bg-no-data"
          >
            <div className={`h-full rounded-full ${meter}`} style={{ width: `${Math.max(0, Math.min(100, left))}%` }} />
          </div>
          <p className="mt-1 text-xs text-ink-muted">
            {left > 0
              ? 'of this window'
              : `SLO missed: ${(d.failedChecks / d.allowedFailures).toLocaleString(undefined, { maximumFractionDigits: 1 })}x the allowed failures`}
          </p>
        </div>
        <div>
          <p className="text-sm text-ink-muted">Failed checks</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums tracking-tight">
            {d.failedChecks.toLocaleString()}{' '}
            <span className="text-base font-normal text-ink-muted">of {d.allowedFailures.toLocaleString()} allowed</span>
          </p>
          <p className="mt-0.5 text-xs text-ink-muted">
            {formatPct(d.uptimePct)} of {d.totalChecks.toLocaleString()} checks succeeded
          </p>
        </div>
        <div>
          <p className="text-sm text-ink-muted">Burn-rate alert</p>
          <p className="mt-1 flex items-center gap-2 text-2xl font-semibold tracking-tight" data-alert-level={d.alertLevel}>
            <span className={`inline-flex size-2.5 rounded-full ${level.dot}`} aria-hidden="true" />
            {level.label}
          </p>
          <p className="mt-0.5 text-xs text-ink-muted">{level.hint}</p>
        </div>
      </div>
      <div className="mt-5">
        <Table head={['Window', 'Checks', 'Failed', 'Burn rate']}>
          {d.windows.map((w) => (
            <tr key={w.window} className="border-t border-black/5">
              <td className="px-3 py-1.5">Last {w.window}</td>
              <td className="px-3 py-1.5">{w.totalChecks.toLocaleString()}</td>
              <td className="px-3 py-1.5">{w.failedChecks.toLocaleString()}</td>
              <td className="px-3 py-1.5">{w.burnRate === null ? '—' : `${w.burnRate}x`}</td>
            </tr>
          ))}
        </Table>
        <p className="mt-2 text-xs text-ink-muted">
          A burn rate of 1x spends the budget in exactly {d.windowDays} days. The budget counts hourly roll-ups, so it
          trails the latest checks by up to 10 minutes.
        </p>
      </div>
    </Card>
  )
}

/** Admin: post a message on an incident's timeline. It does not change the incident itself. */
function IncidentUpdateForm({ incidentId, resolved }: { incidentId: string; resolved: boolean }) {
  const post = usePostIncidentUpdate()
  const [status, setStatus] = useState<IncidentUpdateStatus>(resolved ? 'RESOLVED' : 'INVESTIGATING')
  const [message, setMessage] = useState('')
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-ink-muted hover:text-ink">Post an update</summary>
      <form
        className="mt-2 flex flex-wrap items-start gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          post.mutate({ incidentId, status, message }, { onSuccess: () => setMessage('') })
        }}
      >
        <label className="sr-only" htmlFor={`update-status-${incidentId}`}>
          Status
        </label>
        <select
          id={`update-status-${incidentId}`}
          name="status"
          value={status}
          onChange={(e) => setStatus(e.target.value as IncidentUpdateStatus)}
          className={`${inputClass} w-auto`}
        >
          {INCIDENT_UPDATE_STATUSES.map((s) => (
            <option key={s} value={s}>
              {UPDATE_LABEL[s]}
            </option>
          ))}
        </select>
        <label className="sr-only" htmlFor={`update-message-${incidentId}`}>
          Message
        </label>
        <input
          id={`update-message-${incidentId}`}
          name="message"
          value={message}
          maxLength={2000}
          placeholder="What customers should know"
          onChange={(e) => setMessage(e.target.value)}
          className={`${inputClass} min-w-0 flex-1`}
        />
        <button type="submit" className={secondaryButton} disabled={post.isPending}>
          {post.isPending ? 'Posting…' : 'Post update'}
        </button>
        {post.isError && (
          <p role="alert" className="w-full text-down">
            {errorMessage(post.error)}
          </p>
        )}
      </form>
    </details>
  )
}

function percentileHint(range: StatsRange, share: string) {
  return ROLLUP_RANGES.includes(range) ? 'estimated from hourly histograms' : `${share} were faster`
}

function IncidentsSection({ id, now }: { id: string; now: number }) {
  const incidents = useIncidents(id)
  const canEdit = useCanEdit()
  const deleteUpdate = useDeleteIncidentUpdate()
  return (
    <Card
      title="Incidents"
      subtitle="Opened when the failure threshold is reached, resolved by the next successful check. Updates appear on the public status page for public monitors."
    >
      {incidents.isPending ? (
        <Skeleton className="h-24" />
      ) : !incidents.data ? (
        <ErrorPanel error={incidents.error} />
      ) : incidents.data.length === 0 ? (
        <p className="py-6 text-center text-sm text-ink-muted">No incidents. Every check so far has passed or recovered before the threshold.</p>
      ) : (
        <Table head={['Started', 'Duration', 'Resolved', 'Cause']}>
          {incidents.data.map((incident, index) => (
            <Fragment key={incident.id}>
              <tr className="border-t border-black/5" data-incident-id={incident.id}>
                <td className="px-3 py-2">{formatDateTime(incident.startedAt)}</td>
                <td className="px-3 py-2">
                  {incident.resolvedAt ? (
                    formatDuration(incident.durationSeconds)
                  ) : (
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <StatusDot status="DOWN" pulse />
                      Ongoing · {formatDuration((now - Date.parse(incident.startedAt)) / 1000)}
                    </span>
                  )}
                </td>
                <td className="px-3 py-2">{incident.resolvedAt ? formatDateTime(incident.resolvedAt) : '—'}</td>
                <td className="px-3 py-2 text-ink-muted">{incident.cause}</td>
              </tr>
              {/* Admins can post on the three latest incidents, so a flappy monitor's list stays short. */}
              {(incident.updates.length > 0 || (canEdit && index < 3)) && (
                <tr>
                  <td colSpan={4} className="space-y-2 px-3 pb-3">
                    <IncidentTimeline
                      updates={incident.updates}
                      onDelete={
                        canEdit
                          ? (u) => {
                              if (confirm('Delete this update?')) deleteUpdate.mutate({ incidentId: incident.id, updateId: u.id })
                            }
                          : undefined
                      }
                    />
                    {canEdit && index < 3 && (
                      <IncidentUpdateForm incidentId={incident.id} resolved={incident.resolvedAt !== null} />
                    )}
                  </td>
                </tr>
              )}
            </Fragment>
          ))}
        </Table>
      )}
    </Card>
  )
}

function ChecksSection({ id }: { id: string }) {
  const checks = useChecks(id)
  return (
    <Card title="Recent checks" subtitle="The latest 20, newest first.">
      {checks.isPending ? (
        <Skeleton className="h-48" />
      ) : !checks.data ? (
        <ErrorPanel error={checks.error} />
      ) : checks.data.length === 0 ? (
        <p className="py-6 text-center text-sm text-ink-muted">No checks yet. The first one runs within a few seconds.</p>
      ) : (
        <Table head={['Time', 'Result', 'HTTP status', 'Response time', 'Error']}>
          {checks.data.map((c) => (
            <tr key={c.id} className="border-t border-black/5" data-check-id={c.id}>
              <td className="px-3 py-2">{formatTime(c.checkedAt)}</td>
              <td className="px-3 py-2">
                <span className="inline-flex items-center gap-1.5">
                  <StatusDot status={c.isUp ? 'UP' : 'DOWN'} />
                  {c.isUp ? 'Up' : 'Down'}
                </span>
              </td>
              <td className="px-3 py-2">{c.statusCode ?? '—'}</td>
              <td className="px-3 py-2">{formatMs(c.responseTimeMs)}</td>
              <td className="px-3 py-2 text-ink-muted">{c.error ?? ''}</td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  )
}

/** Embeddable SVG badges: shown for public, active monitors, the only ones the API serves badges for. */
function BadgeSection({ monitor }: { monitor: Monitor }) {
  const origin = window.location.origin
  const badges = [
    { label: 'Status', path: `/api/badges/${monitor.id}/status.svg` },
    { label: 'Uptime, 30 days', path: `/api/badges/${monitor.id}/uptime.svg?range=30d` },
  ]
  return (
    <Card title="Embed a badge" subtitle="Markdown for a README or wiki. Badges refresh every minute and link to the status page.">
      <ul className="space-y-4">
        {badges.map((b) => (
          <li key={b.path} className="space-y-2">
            <div className="flex items-center gap-3 text-sm">
              <span className="w-32 shrink-0 text-ink-muted">{b.label}</span>
              <img src={b.path} alt={`${monitor.name} ${b.label.toLowerCase()} badge`} height={20} />
            </div>
            <code className="block overflow-x-auto whitespace-nowrap rounded bg-page px-2 py-1 text-xs">
              {`[![${monitor.name}](${origin}${b.path})](${origin}/status)`}
            </code>
          </li>
        ))}
      </ul>
    </Card>
  )
}

function Card({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-black/10 bg-surface p-5">
      <h2 className="font-semibold">{title}</h2>
      {subtitle && <p className="mt-0.5 text-sm text-ink-muted">{subtitle}</p>}
      <div className="mt-4">{children}</div>
    </section>
  )
}

function Table({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm tabular-nums">
        <thead className="text-xs text-ink-muted">
          <tr>
            {head.map((h) => (
              <th key={h} className="px-3 pb-2 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  )
}

function DetailSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading monitor">
      <Skeleton className="h-5 w-32" />
      <Skeleton className="h-[132px]" />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-[94px]" />
        ))}
      </div>
      <Skeleton className="h-[300px]" />
    </div>
  )
}
