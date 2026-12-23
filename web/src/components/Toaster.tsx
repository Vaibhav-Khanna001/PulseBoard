import { Link } from 'react-router'
import { dismiss, useToasts } from '../lib/toast.ts'
import { StatusDot } from './StatusBadge.tsx'

/** The live region is always rendered, so screen readers announce toasts as they arrive. */
export function Toaster() {
  const list = useToasts()
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-[min(22rem,calc(100vw-2rem))] flex-col gap-2"
    >
      {list.map((t) => (
        <div
          key={t.id}
          data-toast
          className="pointer-events-auto flex items-center gap-3 rounded-lg border border-black/10 bg-surface px-4 py-3 text-sm shadow-lg"
        >
          {t.status && <StatusDot status={t.status} />}
          {t.href ? (
            <Link to={t.href} className="min-w-0 flex-1 font-medium hover:underline">
              {t.title}
            </Link>
          ) : (
            <span className="min-w-0 flex-1 font-medium">{t.title}</span>
          )}
          <button
            type="button"
            onClick={() => dismiss(t.id)}
            aria-label="Dismiss"
            className="rounded px-1 text-ink-muted hover:text-ink"
          >
            ×
          </button>
        </div>
      ))}
    </div>
  )
}
