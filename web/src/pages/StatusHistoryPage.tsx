import { Link } from 'react-router'
import { useIncidentHistory } from '../api/hooks.ts'
import { PublicIncidentItem } from '../components/PublicIncidentItem.tsx'
import { Skeleton } from '../components/QueryState.tsx'
import { StatusShell } from '../components/StatusShell.tsx'
import { secondaryButton } from '../lib/styles.ts'
import { useNow } from '../lib/useNow.ts'

const monthFormat = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' })

/** Every incident of the public services, newest first, grouped by month, a page at a time. */
export function StatusHistoryPage() {
  const history = useIncidentHistory()
  const now = useNow()
  const incidents = history.data?.pages.flatMap((p) => p.incidents) ?? []

  const months: { label: string; items: typeof incidents }[] = []
  for (const i of incidents) {
    const label = monthFormat.format(new Date(i.startedAt))
    const last = months.at(-1)
    if (last?.label === label) last.items.push(i)
    else months.push({ label, items: [i] })
  }

  return (
    <StatusShell
      title="Incident history · PulseBoard"
      aside={
        <Link to="/status" className="text-sm text-ink-muted underline hover:text-ink">
          Current status
        </Link>
      }
    >
      <h1 className="text-2xl font-semibold tracking-tight">Incident history</h1>
      {history.isPending ? (
        <Skeleton className="h-64 rounded-xl" />
      ) : history.isError && incidents.length === 0 ? (
        <p role="alert" className="rounded-xl border border-black/10 bg-surface p-6 text-sm">
          The incident history can't be loaded right now. This page retries automatically.
        </p>
      ) : incidents.length === 0 ? (
        <p className="rounded-xl border border-black/10 bg-surface p-6 text-center text-sm text-ink-muted">
          No incidents reported.
        </p>
      ) : (
        <>
          {months.map((m) => (
            <section key={m.label} aria-label={m.label} className="rounded-xl border border-black/10 bg-surface">
              <h2 className="border-b border-black/10 px-5 py-3 font-semibold">{m.label}</h2>
              <ul>
                {m.items.map((i) => (
                  <PublicIncidentItem key={i.id} incident={i} now={now} />
                ))}
              </ul>
            </section>
          ))}
          {history.hasNextPage && (
            <div className="text-center">
              <button
                type="button"
                className={secondaryButton}
                disabled={history.isFetchingNextPage}
                onClick={() => void history.fetchNextPage()}
              >
                {history.isFetchingNextPage ? 'Loading…' : 'Show older incidents'}
              </button>
            </div>
          )}
        </>
      )}
    </StatusShell>
  )
}
