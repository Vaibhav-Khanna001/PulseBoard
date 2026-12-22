import type { PublicIncident } from '../api/types.ts'
import { formatDateTime, formatDuration } from '../lib/format.ts'
import { IncidentTimeline } from './IncidentTimeline.tsx'

/** One incident as the public sees it: service, when, how long, and the team's updates. */
export function PublicIncidentItem({ incident: i, now }: { incident: PublicIncident; now: number }) {
  const ongoing = i.resolvedAt === null
  const seconds = ongoing ? Math.round((now - Date.parse(i.startedAt)) / 1000) : i.durationSeconds
  return (
    <li className="border-b border-black/5 px-5 py-4 last:border-b-0" data-incident={ongoing ? 'ongoing' : 'resolved'}>
      <p className="flex flex-wrap items-baseline justify-between gap-x-4">
        <span className="font-medium">{i.monitorName}</span>
        <span className="text-sm tabular-nums text-ink-muted">
          {formatDateTime(i.startedAt)} · {ongoing ? `ongoing for ${formatDuration(seconds)}` : `down for ${formatDuration(seconds)}`}
        </span>
      </p>
      {i.updates.length > 0 && (
        <div className="mt-2">
          <IncidentTimeline updates={i.updates} />
        </div>
      )}
    </li>
  )
}
