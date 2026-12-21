import type { MonitorStatus } from '../api/types.ts'
import { STATUS_DOT, STATUS_LABEL } from '../lib/status.ts'

/** A coloured dot that is always paired with a text label: colour never carries meaning alone. */
export function StatusDot({ status, pulse = false }: { status: MonitorStatus; pulse?: boolean }) {
  return (
    <span className="relative inline-flex size-2.5 shrink-0" aria-hidden="true">
      {pulse && status === 'DOWN' && (
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-down opacity-60" />
      )}
      <span className={`relative inline-flex size-2.5 rounded-full ${STATUS_DOT[status]}`} />
    </span>
  )
}

export function StatusBadge({ status }: { status: MonitorStatus }) {
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full border border-black/10 bg-surface px-2.5 py-0.5 text-xs font-medium text-ink"
      data-status={status}
    >
      <StatusDot status={status} pulse />
      {STATUS_LABEL[status]}
    </span>
  )
}
