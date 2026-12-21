import type { ReactNode } from 'react'

/** A labelled headline number. */
export function StatTile({
  label,
  value,
  hint,
  icon,
}: {
  label: string
  value: ReactNode
  hint?: ReactNode
  icon?: ReactNode
}) {
  return (
    <div className="rounded-xl border border-black/10 bg-surface p-4">
      <p className="flex items-center gap-2 text-sm text-ink-muted">
        {icon}
        {label}
      </p>
      <p className="mt-1 text-2xl font-semibold tabular-nums tracking-tight text-ink">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-ink-muted">{hint}</p>}
    </div>
  )
}
