import { Link } from 'react-router'
import { useIncidentHistory, useStatus } from '../api/hooks.ts'
import type { OverallStatus, StatusMaintenance, StatusPage as StatusPageData } from '../api/types.ts'
import { DailyUptimeBar } from '../components/DailyUptimeBar.tsx'
import { Skeleton } from '../components/QueryState.tsx'
import { StatusDot } from '../components/StatusBadge.tsx'
import { PublicIncidentItem } from '../components/PublicIncidentItem.tsx'
import { StatusShell } from '../components/StatusShell.tsx'
import { WakeUpNotice } from '../components/WakeUpNotice.tsx'
import { formatDateTime, formatPct, timeAgo } from '../lib/format.ts'
import { STATUS_LABEL } from '../lib/status.ts'
import { useNow } from '../lib/useNow.ts'

const BANNER: Record<OverallStatus, { title: string; className: string; icon: 'check' | 'alert' }> = {
  OPERATIONAL: { title: 'All systems operational', className: 'bg-up text-white', icon: 'check' },
  UNDER_MAINTENANCE: { title: 'Under maintenance', className: 'bg-maintenance text-white', icon: 'check' },
  DEGRADED_PERFORMANCE: { title: 'Degraded performance', className: 'bg-warning text-[#0b0b0b]', icon: 'alert' },
  PARTIAL_OUTAGE: { title: 'Partial outage', className: 'bg-serious text-[#0b0b0b]', icon: 'alert' },
  MAJOR_OUTAGE: { title: 'Major outage', className: 'bg-down text-white', icon: 'alert' },
}

/** The public page a team shares with its users: read-only, no operator navigation, no URLs. */
export function StatusPage() {
  const status = useStatus()
  const now = useNow()

  return (
    <StatusShell
      title="Status · PulseBoard"
      aside={
        status.data && (
          <p className="text-sm text-ink-muted" aria-live="polite">
            Updated {timeAgo(status.data.updatedAt, now)}
          </p>
        )
      }
    >
      {!status.data && <WakeUpNotice />}
      {status.isPending ? (
        <div aria-busy="true" aria-label="Loading status" className="space-y-6">
          <Skeleton className="h-[76px] rounded-xl" />
          <Skeleton className="h-80 rounded-xl" />
        </div>
      ) : !status.data ? (
        <div role="alert" className="rounded-xl border border-black/10 bg-surface p-6">
          <p className="text-lg font-semibold">Status is temporarily unavailable</p>
          <p className="mt-1 text-sm text-ink-muted">
            We can't load the current status right now. This page retries automatically.
          </p>
        </div>
      ) : (
        <>
          {status.isError && (
            <p role="alert" className="rounded-lg border border-black/10 bg-surface px-4 py-2 text-sm text-ink-muted">
              Reconnecting… the status below may be out of date.
            </p>
          )}
          <Banner data={status.data} />
          <Maintenance windows={status.data.maintenance} now={now} />
          <Services data={status.data} />
          <RecentIncidents now={now} />
        </>
      )}
    </StatusShell>
  )
}

/** Planned work, in progress first. */
function Maintenance({ windows, now }: { windows: StatusMaintenance[]; now: number }) {
  if (windows.length === 0) return null
  return (
    <section aria-label="Maintenance" className="space-y-3">
      {windows.map((w) => {
        const active = Date.parse(w.startsAt) <= now
        return (
          <article
            key={w.id}
            data-maintenance={active ? 'active' : 'scheduled'}
            className="rounded-xl border border-maintenance/30 bg-maintenance/5 px-5 py-4"
          >
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
              {active ? 'Maintenance in progress' : 'Scheduled maintenance'}
            </p>
            <h2 className="mt-1 font-semibold">{w.title}</h2>
            <p className="mt-0.5 text-sm text-ink-muted">
              {formatDateTime(w.startsAt)} – {formatDateTime(w.endsAt)} · {w.services.join(', ')}
            </p>
          </article>
        )
      })}
    </section>
  )
}

/** The latest incidents with the team's updates, and a link to the full history. */
function RecentIncidents({ now }: { now: number }) {
  const history = useIncidentHistory(5)
  const incidents = history.data?.pages[0]?.incidents
  if (!incidents) return null
  return (
    <section aria-label="Recent incidents" className="rounded-xl border border-black/10 bg-surface">
      <div className="flex items-baseline justify-between border-b border-black/10 px-5 py-3">
        <h2 className="font-semibold">Recent incidents</h2>
        <Link to="/status/history" className="text-sm text-ink-muted underline hover:text-ink">
          Incident history
        </Link>
      </div>
      {incidents.length === 0 ? (
        <p className="px-5 py-6 text-center text-sm text-ink-muted">No incidents reported.</p>
      ) : (
        <ul>
          {incidents.map((i) => (
            <PublicIncidentItem key={i.id} incident={i} now={now} />
          ))}
        </ul>
      )}
    </section>
  )
}

function Banner({ data }: { data: StatusPageData }) {
  const banner = BANNER[data.overall]
  const down = data.monitors.filter((m) => m.status === 'DOWN').length
  const slow = data.monitors.filter((m) => m.status === 'DEGRADED').length
  return (
    <section
      data-overall={data.overall}
      className={`flex items-center gap-4 rounded-xl px-5 py-5 shadow-sm ${banner.className}`}
    >
      <BannerIcon kind={banner.icon} />
      <div>
        <h1 className="text-xl font-semibold">{banner.title}</h1>
        {down > 0 && (
          <p className="text-sm opacity-90">
            {down} of {data.monitors.length} services {down === 1 ? 'is' : 'are'} not responding
          </p>
        )}
        {down === 0 && slow > 0 && (
          <p className="text-sm opacity-90">
            {slow} of {data.monitors.length} services {slow === 1 ? 'is' : 'are'} responding slowly
          </p>
        )}
      </div>
    </section>
  )
}

function BannerIcon({ kind }: { kind: 'check' | 'alert' }) {
  return (
    <svg viewBox="0 0 24 24" className="size-8 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
      <circle cx="12" cy="12" r="10" />
      {kind === 'check' ? (
        <path d="m7.5 12.5 3 3 6-6.5" strokeLinecap="round" strokeLinejoin="round" />
      ) : (
        <path d="M12 7v6M12 16.5v.5" strokeLinecap="round" />
      )}
    </svg>
  )
}

function Services({ data }: { data: StatusPageData }) {
  // The API sorts by group, ungrouped last; show headings only when there is more than one group.
  const sections: { name: string | null; monitors: StatusPageData['monitors'] }[] = []
  for (const m of data.monitors) {
    const last = sections.at(-1)
    if (last && last.name === m.groupName) last.monitors.push(m)
    else sections.push({ name: m.groupName, monitors: [m] })
  }
  const grouped = sections.length > 1
  if (data.monitors.length === 0) {
    return (
      <section className="rounded-xl border border-black/10 bg-surface p-6 text-center text-sm text-ink-muted">
        No public services yet.
      </section>
    )
  }
  return (
    <section aria-label="Services" className="rounded-xl border border-black/10 bg-surface">
      <div className="flex items-baseline justify-between border-b border-black/10 px-5 py-3">
        <h2 className="font-semibold">Services</h2>
        <p className="text-xs text-ink-muted">Daily uptime over the last 90 days (UTC)</p>
      </div>
      {sections.map((section) => (
        <div key={section.name ?? ''} data-group={grouped ? (section.name ?? 'Other') : undefined}>
          {grouped && (
            <h3 className="border-b border-black/5 bg-page px-5 py-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">
              {section.name ?? 'Other'}
            </h3>
          )}
          <ul>
            {section.monitors.map((m) => (
              <li key={m.id} className="border-b border-black/5 px-5 py-4" data-monitor-row={m.name}>
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                  <h4 className="font-medium">{m.name}</h4>
                  <p className="flex items-center gap-3 text-sm">
                    <span className="tabular-nums text-ink-muted">{formatPct(m.uptime90d)} uptime (90 days)</span>
                    <span className="inline-flex items-center gap-1.5 font-medium" data-status={m.status}>
                      <StatusDot status={m.status} pulse />
                      {STATUS_LABEL[m.status]}
                    </span>
                  </p>
                </div>
                <div className="mt-3">
                  <DailyUptimeBar days={m.days} />
                </div>
              </li>
            ))}
          </ul>
        </div>
      ))}
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-xs text-ink-muted">
        <span>90 days ago</span>
        <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <Swatch className="bg-up" label="99.9% or more" />
          <Swatch className="bg-warning" label="99% or more" />
          <Swatch className="bg-down" label="Below 99%" />
          <Swatch className="bg-no-data" label="No data" />
        </span>
        <span>Today</span>
      </div>
    </section>
  )
}

function Swatch({ className, label }: { className: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`inline-block size-2.5 rounded-[2px] ${className}`} aria-hidden="true" />
      {label}
    </span>
  )
}
