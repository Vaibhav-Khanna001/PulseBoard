import type { IncidentUpdate } from '../api/types.ts'
import { formatDateTime } from '../lib/format.ts'
import { UPDATE_LABEL } from '../lib/status.ts'

/** The team's updates on an incident, newest first, as status pages show them. */
export function IncidentTimeline({
  updates,
  onDelete,
}: {
  updates: IncidentUpdate[]
  /** Admins can remove an update; omit for read-only views. */
  onDelete?: (update: IncidentUpdate) => void
}) {
  if (updates.length === 0) return null
  return (
    <ol className="space-y-2 border-l-2 border-hairline pl-4" aria-label="Updates">
      {[...updates].reverse().map((u) => (
        <li key={u.id} className="text-sm" data-update-status={u.status}>
          <p>
            <strong className="font-semibold">{UPDATE_LABEL[u.status]}</strong>
            <span className="text-ink"> · {u.message}</span>
          </p>
          <p className="flex items-center gap-3 text-xs text-ink-muted">
            <time dateTime={u.createdAt}>{formatDateTime(u.createdAt)}</time>
            {onDelete && (
              <button type="button" onClick={() => onDelete(u)} className="underline hover:text-ink">
                Delete
              </button>
            )}
          </p>
        </li>
      ))}
    </ol>
  )
}
