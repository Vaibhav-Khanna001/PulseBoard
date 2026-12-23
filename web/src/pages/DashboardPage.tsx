import { useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router'
import { useCanEdit, useMonitors } from '../api/hooks.ts'
import { MONITOR_STATUSES, MONITOR_TYPES, type MonitorListItem, type MonitorStatus } from '../api/types.ts'
import { MonitorCard } from '../components/MonitorCard.tsx'
import { MonitorForm } from '../components/MonitorForm.tsx'
import { EmptyState, ErrorPanel, Skeleton } from '../components/QueryState.tsx'
import { StatTile } from '../components/StatTile.tsx'
import { StatusDot } from '../components/StatusBadge.tsx'
import { STATUS_LABEL } from '../lib/status.ts'
import { primaryButton, secondaryButton } from '../lib/styles.ts'
import { useNow } from '../lib/useNow.ts'

export function DashboardPage() {
  const monitors = useMonitors()
  const now = useNow()
  const [adding, setAdding] = useState(false)
  const canEdit = useCanEdit()
  const [params, setParams] = useSearchParams()
  const filters = { q: params.get('q') ?? '', status: params.get('status') ?? '', type: params.get('type') ?? '' }
  const setFilter = (key: keyof typeof filters, value: string) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        if (value) next.set(key, value)
        else next.delete(key)
        return next
      },
      { replace: true },
    )
  const shown = monitors.data ? filterMonitors(monitors.data, filters) : []
  const addButton = canEdit && (
    <button type="button" onClick={() => setAdding(true)} className={primaryButton}>
      Add monitor
    </button>
  )

  return (
    <div className="space-y-6">
      <PageHeader count={monitors.data?.length} unavailable={monitors.isError && !monitors.data} action={addButton} />
      {adding && canEdit && <MonitorForm onClose={() => setAdding(false)} />}

      {monitors.isPending ? (
        <LoadingDashboard />
      ) : monitors.isError && !monitors.data ? (
        <ErrorPanel title="Could not load monitors" error={monitors.error} onRetry={() => void monitors.refetch()} />
      ) : monitors.data.length === 0 ? (
        <EmptyState title="No monitors yet">
          <p>Add a website, API, port, DNS record, certificate or cron job and PulseBoard will start checking it right away.</p>
          {addButton && <div className="mt-4">{addButton}</div>}
        </EmptyState>
      ) : (
        <>
          {monitors.isError && (
            <ErrorPanel title="Showing the last data received" error={monitors.error} />
          )}
          <Summary monitors={monitors.data} />
          <Filters values={filters} onChange={setFilter} shown={shown.length} total={monitors.data.length} />
          {shown.length === 0 && (
            <EmptyState title="No monitors match these filters">
              <button type="button" className={`${secondaryButton} mt-4`} onClick={() => setParams({}, { replace: true })}>
                Clear filters
              </button>
            </EmptyState>
          )}
          {groupMonitors(shown).map(([group, items]) => (
            <section key={group ?? ''} aria-label={group ?? 'Monitors'} className="space-y-3">
              {group !== null && (
                <h2 className="text-sm font-medium text-ink-muted">
                  {group} <span className="tabular-nums">({items.length})</span>
                </h2>
              )}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {items.map((m) => (
                  <MonitorCard key={m.id} monitor={m} now={now} />
                ))}
              </div>
            </section>
          ))}
        </>
      )}
    </div>
  )
}

type FilterValues = { q: string; status: string; type: string }

/** Text matches name, target or group, case-insensitively; empty filters match everything. */
function filterMonitors(monitors: MonitorListItem[], { q, status, type }: FilterValues): MonitorListItem[] {
  const needle = q.trim().toLowerCase()
  return monitors.filter(
    (m) =>
      (!status || m.status === status) &&
      (!type || m.type === type) &&
      (!needle || [m.name, m.url, m.groupName ?? ''].some((s) => s.toLowerCase().includes(needle))),
  )
}

// inputClass without its form-field layout (mt-1 block w-full), for an inline row
const filterInput =
  'rounded-lg border border-black/15 bg-surface px-3 py-2 text-sm placeholder:text-ink-muted/60 focus:border-ink focus:outline-none'

function Filters({
  values,
  onChange,
  shown,
  total,
}: {
  values: FilterValues
  onChange: (key: keyof FilterValues, value: string) => void
  shown: number
  total: number
}) {
  return (
    <search aria-label="Filter monitors" className="flex flex-wrap items-center gap-3">
      <input
        type="search"
        aria-label="Search monitors"
        placeholder="Search by name, URL or group"
        value={values.q}
        onChange={(e) => onChange('q', e.target.value)}
        className={`${filterInput} min-w-56 flex-1`}
      />
      <select aria-label="Status" value={values.status} onChange={(e) => onChange('status', e.target.value)} className={filterInput}>
        <option value="">All statuses</option>
        {MONITOR_STATUSES.map((s) => (
          <option key={s} value={s}>
            {STATUS_LABEL[s]}
          </option>
        ))}
      </select>
      <select aria-label="Type" value={values.type} onChange={(e) => onChange('type', e.target.value)} className={filterInput}>
        <option value="">All types</option>
        {MONITOR_TYPES.map((t) => (
          <option key={t} value={t}>
            {t}
          </option>
        ))}
      </select>
      {shown !== total && (
        <p role="status" className="text-sm text-ink-muted tabular-nums">
          {shown} of {total}
        </p>
      )}
    </search>
  )
}

/**
 * Sections by group name, alphabetically, with ungrouped monitors last as "Other".
 * With no groups at all, one untitled section (null) keeps the flat grid.
 */
function groupMonitors(monitors: MonitorListItem[]): [string | null, MonitorListItem[]][] {
  if (monitors.every((m) => !m.groupName)) return [[null, monitors]]
  const groups = new Map<string, MonitorListItem[]>()
  for (const m of monitors) {
    const key = m.groupName ?? 'Other'
    groups.set(key, [...(groups.get(key) ?? []), m])
  }
  return [...groups.entries()].sort(([a], [b]) => (a === 'Other' ? 1 : b === 'Other' ? -1 : a.localeCompare(b)))
}

function PageHeader({ count, unavailable, action }: { count: number | undefined; unavailable: boolean; action: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Monitors</h1>
        <p className="mt-1 text-sm text-ink-muted">
          {unavailable
            ? 'Monitors are unavailable right now'
            : count === undefined
            ? 'Loading…'
            : `${count} ${count === 1 ? 'monitor' : 'monitors'}, checked on their own schedules`}
        </p>
      </div>
      {action}
    </div>
  )
}

const SUMMARY: { status: MonitorStatus; label: string }[] = [
  { status: 'UP', label: 'Up' },
  { status: 'DEGRADED', label: 'Degraded' },
  { status: 'DOWN', label: 'Down' },
  { status: 'PAUSED', label: 'Paused' },
]

function Summary({ monitors }: { monitors: MonitorListItem[] }) {
  const count = (status: MonitorStatus) => monitors.filter((m) => m.status === status).length
  const pending = count('PENDING')
  return (
    <section aria-label="Summary" className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
      {SUMMARY.map(({ status, label }) => (
        <StatTile key={status} label={label} value={count(status)} icon={<StatusDot status={status} />} />
      ))}
      <StatTile label="Total" value={monitors.length} hint={pending > 0 ? `${pending} pending first check` : undefined} />
    </section>
  )
}

function LoadingDashboard() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading monitors">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
        {[0, 1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-[86px]" />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-[150px]" />
        ))}
      </div>
    </div>
  )
}
