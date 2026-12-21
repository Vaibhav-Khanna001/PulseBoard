import type { ReactNode } from 'react'
import { errorMessage } from '../api/client.ts'

/** A grey placeholder block shown while data loads. */
export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`animate-pulse rounded-lg bg-black/5 ${className}`} aria-hidden="true" />
}

export function ErrorPanel({
  title = 'Could not load this data',
  error,
  onRetry,
}: {
  title?: string
  error: unknown
  onRetry?: () => void
}) {
  return (
    <div role="alert" className="rounded-xl border border-down/30 bg-down/5 p-4 text-sm">
      <p className="font-medium text-ink">{title}</p>
      <p className="mt-1 text-ink-muted">{errorMessage(error)}</p>
      <p className="mt-1 text-ink-muted">PulseBoard keeps retrying in the background.</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-3 rounded-md border border-black/10 bg-surface px-3 py-1.5 font-medium hover:bg-black/5"
        >
          Retry now
        </button>
      )}
    </div>
  )
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-black/15 bg-surface px-6 py-12 text-center">
      <p className="font-medium text-ink">{title}</p>
      {children && <div className="mt-2 text-sm text-ink-muted">{children}</div>}
    </div>
  )
}
