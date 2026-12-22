import { useStatus } from '../api/hooks.ts'
import type { OverallStatus, StatusPage as StatusPageData } from '../api/types.ts'
import { Logo } from '../components/Logo.tsx'
import { DailyUptimeBar } from '../components/DailyUptimeBar.tsx'
import { Skeleton } from '../components/QueryState.tsx'
import { StatusDot } from '../components/StatusBadge.tsx'
import { WakeUpNotice } from '../components/WakeUpNotice.tsx'
import { formatPct, timeAgo } from '../lib/format.ts'
import { STATUS_LABEL } from '../lib/status.ts'
import { useNow } from '../lib/useNow.ts'

const BANNER: Record<OverallStatus, { title: string; className: string; icon: 'check' | 'alert' }> = {
  OPERATIONAL: { title: 'All systems operational', className: 'bg-up text-white', icon: 'check' },
  DEGRADED_PERFORMANCE: { title: 'Degraded performance', className: 'bg-warning text-[#0b0b0b]', icon: 'alert' },
  PARTIAL_OUTAGE: { title: 'Partial outage', className: 'bg-serious text-[#0b0b0b]', icon: 'alert' },
  MAJOR_OUTAGE: { title: 'Major outage', className: 'bg-down text-white', icon: 'alert' },
}

/** The public page a team shares with its users: read-only, no operator navigation, no URLs. */
export function StatusPage() {
  const status = useStatus()
  const now = useNow()

  return (
    <div className="min-h-screen">
      <title>Status · PulseBoard</title>
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <header className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-lg font-semibold tracking-tight">
            <Logo />
            PulseBoard <span className="font-normal text-ink-muted">Status</span>
          </div>
          {status.data && (
            <p className="text-sm text-ink-muted" aria-live="polite">
              Updated {timeAgo(status.data.updatedAt, now)}
            </p>
          )}
        </header>

        <main className="mt-8 space-y-6">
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
              <Services data={status.data} />
            </>
          )}
        </main>

        <footer className="mt-10 text-center text-xs text-ink-muted">
          Powered by PulseBoard · checks run continuously; this page refreshes on its own
        </footer>
      </div>
    </div>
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
      <ul>
        {data.monitors.map((m) => (
          <li key={m.id} className="border-b border-black/5 px-5 py-4 last:border-b-0" data-monitor-row={m.name}>
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
              <h3 className="font-medium">{m.name}</h3>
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
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-black/10 px-5 py-3 text-xs text-ink-muted">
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
