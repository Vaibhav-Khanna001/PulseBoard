import { Link } from 'react-router'
import type { MonitorListItem } from '../api/types.ts'
import { formatInterval, formatMs, formatPct, hostOf, timeAgo } from '../lib/format.ts'
import { StatusBadge } from './StatusBadge.tsx'
import { UptimeBar } from './UptimeBar.tsx'

export const CARD_SLOTS = 30

export function MonitorCard({ monitor, now }: { monitor: MonitorListItem; now: number }) {
  return (
    <Link
      to={`/monitors/${monitor.id}`}
      className={`group block rounded-xl border border-black/10 bg-surface p-4 transition-shadow hover:shadow-md ${
        monitor.status === 'PAUSED' ? 'opacity-70' : ''
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate font-medium text-ink group-hover:underline group-hover:underline-offset-4">
            {monitor.name}
          </h2>
          <p className="mt-0.5 truncate text-sm text-ink-muted">
            {monitor.method} {hostOf(monitor.url)} · every {formatInterval(monitor.intervalSeconds)}
            {!monitor.isPublic && ' · private'}
          </p>
        </div>
        <StatusBadge status={monitor.status} />
      </div>

      <div className="mt-4">
        <UptimeBar values={monitor.recent} slots={CARD_SLOTS} />
      </div>

      <dl className="mt-3 grid grid-cols-3 gap-2 text-sm">
        <div>
          <dt className="text-xs text-ink-muted">Uptime 24h</dt>
          <dd className="font-medium tabular-nums">{formatPct(monitor.uptime24h)}</dd>
        </div>
        <div>
          <dt className="text-xs text-ink-muted">Last response</dt>
          <dd className="font-medium tabular-nums">{formatMs(monitor.lastResponseTimeMs)}</dd>
        </div>
        <div>
          <dt className="text-xs text-ink-muted">Checked</dt>
          <dd className="font-medium tabular-nums">{timeAgo(monitor.lastCheckedAt, now)}</dd>
        </div>
      </dl>
    </Link>
  )
}
