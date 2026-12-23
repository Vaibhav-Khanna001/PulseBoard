import { useState } from 'react'
import { errorMessage } from '../api/client.ts'
import { useCanEdit, useCreateMaintenance, useDeleteMaintenance, useMaintenance, useMonitors } from '../api/hooks.ts'
import type { MaintenanceWindow } from '../api/types.ts'
import { EmptyState, ErrorPanel, Skeleton } from '../components/QueryState.tsx'
import { formatDateTime } from '../lib/format.ts'
import { dangerButton, inputClass, primaryButton, secondaryButton } from '../lib/styles.ts'
import { toast } from '../lib/toast.ts'
import { useNow } from '../lib/useNow.ts'

/** `<input type="datetime-local">` wants local time without a zone. */
function toLocalInput(ms: number): string {
  const d = new Date(ms - new Date(ms).getTimezoneOffset() * 60_000)
  return d.toISOString().slice(0, 16)
}

/** Planned work: monitors in a window are not checked and open no incidents. */
export function MaintenancePage() {
  const windows = useMaintenance()
  const canEdit = useCanEdit()
  const [creating, setCreating] = useState(false)
  const now = useNow()

  const phase = (w: MaintenanceWindow) =>
    Date.parse(w.endsAt) <= now ? 'ended' : Date.parse(w.startsAt) <= now ? 'active' : 'scheduled'
  const sections = [
    { key: 'active', title: 'In progress' },
    { key: 'scheduled', title: 'Scheduled' },
    { key: 'ended', title: 'Ended in the last 7 days' },
  ] as const

  return (
    <div className="space-y-6">
      <title>Maintenance · PulseBoard</title>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Maintenance</h1>
          <p className="mt-1 text-sm text-ink-muted">
            During a window its monitors are not checked, show Maintenance, and raise no incidents or alerts.
          </p>
        </div>
        {canEdit && !creating && (
          <button type="button" className={primaryButton} onClick={() => setCreating(true)}>
            Schedule maintenance
          </button>
        )}
      </div>

      {creating && <MaintenanceForm onDone={() => setCreating(false)} />}

      {windows.isPending ? (
        <Skeleton className="h-40" />
      ) : !windows.data ? (
        <ErrorPanel title="Could not load maintenance windows" error={windows.error} />
      ) : windows.data.length === 0 ? (
        <EmptyState title="No maintenance scheduled" />
      ) : (
        sections.map(({ key, title }) => {
          const items = windows.data.filter((w) => phase(w) === key)
          if (items.length === 0) return null
          return (
            <section key={key} aria-label={title} className="rounded-xl border border-black/10 bg-surface">
              <h2 className="border-b border-black/10 px-5 py-3 font-semibold">{title}</h2>
              <ul>
                {items.map((w) => (
                  <WindowItem key={w.id} window={w} ended={key === 'ended'} active={key === 'active'} canEdit={canEdit} />
                ))}
              </ul>
            </section>
          )
        })
      )}
    </div>
  )
}

function WindowItem({
  window: w,
  active,
  ended,
  canEdit,
}: {
  window: MaintenanceWindow
  active: boolean
  ended: boolean
  canEdit: boolean
}) {
  const remove = useDeleteMaintenance()
  const label = active ? 'End now' : ended ? 'Delete' : 'Cancel'
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 border-b border-black/5 px-5 py-4 last:border-b-0" data-window={w.title}>
      <div>
        <p className="font-medium">{w.title}</p>
        <p className="text-sm text-ink-muted">
          {formatDateTime(w.startsAt)} – {formatDateTime(w.endsAt)} · {w.monitors.map((m) => m.name).join(', ')}
        </p>
      </div>
      {canEdit && (
        <button
          type="button"
          className={active ? dangerButton : secondaryButton}
          disabled={remove.isPending}
          onClick={() => {
            if (confirm(`${label}: "${w.title}"?`)) remove.mutate(w.id, { onSuccess: () => toast({ title: `${active ? 'Ended' : ended ? 'Deleted' : 'Cancelled'} ${w.title}` }) })
          }}
        >
          {label}
        </button>
      )}
    </li>
  )
}

function MaintenanceForm({ onDone }: { onDone: () => void }) {
  const monitors = useMonitors()
  const create = useCreateMaintenance()
  const [title, setTitle] = useState('')
  const [startsAt, setStartsAt] = useState(() => toLocalInput(Date.now()))
  const [endsAt, setEndsAt] = useState(() => toLocalInput(Date.now() + 3_600_000))
  const [selected, setSelected] = useState<string[]>([])

  return (
    <form
      noValidate
      aria-label="Schedule maintenance"
      className="space-y-4 rounded-xl border border-black/10 bg-surface p-5"
      onSubmit={(e) => {
        e.preventDefault()
        const iso = (local: string) => (local ? new Date(local).toISOString() : '')
        create.mutate(
          { title, startsAt: iso(startsAt), endsAt: iso(endsAt), monitorIds: selected },
          {
            onSuccess: () => {
              toast({ title: `Scheduled ${title}` })
              onDone()
            },
          },
        )
      }}
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block text-sm sm:col-span-3">
          <span className="font-medium">Title</span>
          <input
            name="title"
            value={title}
            maxLength={120}
            placeholder="e.g. Database upgrade"
            onChange={(e) => setTitle(e.target.value)}
            className={`${inputClass} mt-1`}
          />
        </label>
        <label className="block text-sm">
          <span className="font-medium">Starts</span>
          <input
            name="startsAt"
            type="datetime-local"
            value={startsAt}
            onChange={(e) => setStartsAt(e.target.value)}
            className={`${inputClass} mt-1`}
          />
        </label>
        <label className="block text-sm">
          <span className="font-medium">Ends</span>
          <input
            name="endsAt"
            type="datetime-local"
            value={endsAt}
            onChange={(e) => setEndsAt(e.target.value)}
            className={`${inputClass} mt-1`}
          />
        </label>
      </div>
      <fieldset>
        <legend className="text-sm font-medium">Monitors</legend>
        <div className="mt-2 grid max-h-56 gap-1 overflow-auto sm:grid-cols-2">
          {monitors.data?.map((m) => (
            <label key={m.id} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="monitorIds"
                value={m.id}
                checked={selected.includes(m.id)}
                onChange={(e) =>
                  setSelected((ids) => (e.target.checked ? [...ids, m.id] : ids.filter((id) => id !== m.id)))
                }
                className="size-4 accent-ink"
              />
              {m.name}
            </label>
          ))}
        </div>
      </fieldset>
      {create.isError && (
        <p role="alert" className="text-sm text-down-text">
          {errorMessage(create.error)}
        </p>
      )}
      <div className="flex justify-end gap-2 border-t border-black/10 pt-4">
        <button type="button" className={secondaryButton} onClick={onDone}>
          Cancel
        </button>
        <button type="submit" className={primaryButton} disabled={create.isPending}>
          {create.isPending ? 'Saving…' : 'Schedule'}
        </button>
      </div>
    </form>
  )
}
