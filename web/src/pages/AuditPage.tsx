import { Link } from 'react-router'
import { useAuditLog, useCanView } from '../api/hooks.ts'
import type { AuditEvent } from '../api/types.ts'
import { EmptyState, ErrorPanel, Skeleton } from '../components/QueryState.tsx'
import { formatDateTime, ROLE_LABEL } from '../lib/format.ts'
import { UPDATE_LABEL } from '../lib/status.ts'
import { secondaryButton } from '../lib/styles.ts'

const VERBS: Record<string, string> = {
  'monitor.created': 'created monitor',
  'monitor.updated': 'edited monitor',
  'monitor.paused': 'paused monitor',
  'monitor.resumed': 'resumed monitor',
  'monitor.deleted': 'deleted monitor',
  'channel.created': 'added channel',
  'channel.deleted': 'deleted channel',
  'maintenance.scheduled': 'scheduled maintenance',
  'maintenance.removed': 'removed maintenance',
  'incident.update_posted': 'posted an incident update',
  'incident.update_deleted': 'deleted an incident update',
  'invite.created': 'invited',
  'invite.revoked': 'revoked the invite for',
  'invite.accepted': 'joined as',
  'user.role_changed': 'changed the role of',
  'user.removed': 'removed',
}

const isRole = (s: string | null): s is keyof typeof ROLE_LABEL => s !== null && s in ROLE_LABEL
const isUpdateStatus = (s: string | null): s is keyof typeof UPDATE_LABEL => s !== null && s in UPDATE_LABEL

/** "Ana created monitor Payments API", with the new role or update status after it. */
function describe(e: AuditEvent): string {
  const actor = e.actorName ?? e.actorEmail ?? 'Someone'
  const verb = VERBS[e.action] ?? e.action
  const detail = isRole(e.detail)
    ? ROLE_LABEL[e.detail].toLowerCase()
    : isUpdateStatus(e.detail)
      ? UPDATE_LABEL[e.detail]
      : e.detail
  if (e.action === 'invite.accepted') return `${actor} ${verb} ${detail ?? ''}`.trim()
  const target = e.targetName ? ` ${e.targetName}` : ''
  const suffix = detail ? (e.action === 'user.role_changed' ? ` to ${detail}` : ` (${detail})`) : ''
  return `${actor} ${verb}${target}${suffix}`
}

export function AuditPage() {
  const canView = useCanView()
  const log = useAuditLog(canView)
  const events = log.data?.pages.flat() ?? []
  return (
    <div className="space-y-6">
      <title>Audit log · PulseBoard</title>
      <div>
        <Link to="/team" className="text-sm text-ink-muted hover:text-ink">
          ← Team
        </Link>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">Audit log</h1>
        <p className="mt-1 text-sm text-ink-muted">Every change made through PulseBoard: who, what and when.</p>
      </div>
      {!canView ? (
        <EmptyState title="Log in to see the audit log" />
      ) : log.isPending ? (
        <Skeleton className="h-60" />
      ) : log.isError ? (
        <ErrorPanel title="Could not load the audit log" error={log.error} onRetry={() => void log.refetch()} />
      ) : events.length === 0 ? (
        <EmptyState title="No changes yet" />
      ) : (
        <>
          <ol className="overflow-hidden rounded-xl border border-black/10 bg-surface">
            {events.map((e) => (
              <li
                key={e.id}
                data-audit={e.action}
                className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-black/5 px-5 py-3 text-sm last:border-b-0"
              >
                <span>{describe(e)}</span>
                <time dateTime={e.at} className="text-xs text-ink-muted tabular-nums">
                  {formatDateTime(e.at)}
                </time>
              </li>
            ))}
          </ol>
          {log.hasNextPage && (
            <button
              type="button"
              className={secondaryButton}
              disabled={log.isFetchingNextPage}
              onClick={() => void log.fetchNextPage()}
            >
              {log.isFetchingNextPage ? 'Loading…' : 'Show older changes'}
            </button>
          )}
        </>
      )}
    </div>
  )
}
