import { useState, type ReactNode } from 'react'
import { useCanEdit, useMonitors } from '../api/hooks.ts'
import type { MonitorListItem, MonitorStatus } from '../api/types.ts'
import { MonitorCard } from '../components/MonitorCard.tsx'
import { MonitorForm } from '../components/MonitorForm.tsx'
import { EmptyState, ErrorPanel, Skeleton } from '../components/QueryState.tsx'
import { StatTile } from '../components/StatTile.tsx'
import { StatusDot } from '../components/StatusBadge.tsx'
import { primaryButton } from '../lib/styles.ts'
import { useNow } from '../lib/useNow.ts'

export function DashboardPage() {
  const monitors = useMonitors()
  const now = useNow()
  const [adding, setAdding] = useState(false)
  const canEdit = useCanEdit()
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
          <p>Add an HTTP endpoint and PulseBoard will start checking it right away.</p>
          {addButton && <div className="mt-4">{addButton}</div>}
        </EmptyState>
      ) : (
        <>
          {monitors.isError && (
            <ErrorPanel title="Showing the last data received" error={monitors.error} />
          )}
          <Summary monitors={monitors.data} />
          <section aria-label="Monitors" className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {monitors.data.map((m) => (
              <MonitorCard key={m.id} monitor={m} now={now} />
            ))}
          </section>
        </>
      )}
    </div>
  )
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
            : `${count} ${count === 1 ? 'endpoint' : 'endpoints'}, checked on their own schedules`}
        </p>
      </div>
      {action}
    </div>
  )
}

const SUMMARY: { status: MonitorStatus; label: string }[] = [
  { status: 'UP', label: 'Up' },
  { status: 'DOWN', label: 'Down' },
  { status: 'PAUSED', label: 'Paused' },
]

function Summary({ monitors }: { monitors: MonitorListItem[] }) {
  const count = (status: MonitorStatus) => monitors.filter((m) => m.status === status).length
  const pending = count('PENDING')
  return (
    <section aria-label="Summary" className="grid grid-cols-2 gap-4 sm:grid-cols-4">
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
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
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
