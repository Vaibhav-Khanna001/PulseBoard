import { useState } from 'react'
import { Link } from 'react-router'
import { errorMessage } from '../api/client.ts'
import {
  useAuthInfo,
  useCanView,
  useCreateInvite,
  useInvites,
  useIsOwner,
  useMe,
  useRemoveUser,
  useRevokeInvite,
  useSetRole,
  useTeam,
} from '../api/hooks.ts'
import { ROLES, type CreatedInvite, type Role, type TeamMember } from '../api/types.ts'
import { EmptyState, ErrorPanel, Skeleton } from '../components/QueryState.tsx'
import { formatDateTime, ROLE_LABEL, timeAgo } from '../lib/format.ts'
import { dangerButton, inputClass, primaryButton, secondaryButton } from '../lib/styles.ts'
import { toast } from '../lib/toast.ts'

const ROLE_HELP: Record<Role, string> = {
  VIEWER: 'see channels, the team and the audit log',
  EDITOR: 'also change monitors, alerts and maintenance',
  OWNER: 'also invite people and change roles',
}

/** Who has access, with what role; owners invite people and change roles. */
export function TeamPage() {
  const info = useAuthInfo()
  const canView = useCanView()
  const isOwner = useIsOwner()
  const team = useTeam(canView && info.data?.required === true)
  const [created, setCreated] = useState<CreatedInvite | null>(null)

  return (
    <div className="space-y-6">
      <title>Team · PulseBoard</title>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Team</h1>
          <p className="mt-1 text-sm text-ink-muted">
            {ROLES.map((r) => `${ROLE_LABEL[r]}s ${ROLE_HELP[r]}`).join('. ')}.
          </p>
        </div>
        {canView && (
          <Link to="/audit" className={secondaryButton}>
            Audit log
          </Link>
        )}
      </div>

      {info.data && !info.data.required ? (
        <EmptyState title="Accounts are off">
          <p>Set ADMIN_PASSWORD on the server to require logins and manage a team.</p>
        </EmptyState>
      ) : !canView ? (
        <EmptyState title="Log in to see the team" />
      ) : team.isPending ? (
        <Skeleton className="h-40" />
      ) : team.isError ? (
        <ErrorPanel title="Could not load the team" error={team.error} onRetry={() => void team.refetch()} />
      ) : (
        <>
          <section aria-label="Members" className="overflow-hidden rounded-xl border border-black/10 bg-surface">
            <ul>
              {team.data.map((m) => (
                <Member key={m.id} member={m} editable={isOwner} />
              ))}
            </ul>
          </section>
          {isOwner && (
            <>
              <InviteForm onCreated={setCreated} />
              {created && <InviteLink invite={created} onDone={() => setCreated(null)} />}
              <PendingInvites />
            </>
          )}
        </>
      )}
    </div>
  )
}

function Member({ member: m, editable }: { member: TeamMember; editable: boolean }) {
  const me = useMe()
  const setRole = useSetRole()
  const remove = useRemoveUser()
  const isMe = me.data?.id === m.id
  const error = setRole.error ?? remove.error
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 border-b border-black/5 px-5 py-4 last:border-b-0" data-member={m.email}>
      <div>
        <p className="font-medium">
          {m.name} {isMe && <span className="text-sm font-normal text-ink-muted">(you)</span>}
        </p>
        <p className="text-sm text-ink-muted">
          {m.email} · {m.lastLoginAt ? `last login ${timeAgo(m.lastLoginAt)}` : 'never logged in'}
        </p>
        {error && (
          <p role="alert" className="mt-1 text-sm text-down-text">
            {errorMessage(error)}
          </p>
        )}
      </div>
      {editable ? (
        <div className="flex items-center gap-2">
          <select
            aria-label={`Role of ${m.name}`}
            value={m.role}
            disabled={setRole.isPending}
            onChange={(e) =>
              setRole.mutate(
                { id: m.id, role: e.target.value as Role },
                { onSuccess: (u) => toast({ title: `${u.name} is now ${ROLE_LABEL[u.role].toLowerCase()}` }) },
              )
            }
            className="rounded-lg border border-black/15 bg-surface px-3 py-2 text-sm"
          >
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABEL[r]}
              </option>
            ))}
          </select>
          {!isMe && (
            <button
              type="button"
              className={dangerButton}
              disabled={remove.isPending}
              onClick={() => {
                if (confirm(`Remove ${m.name}? They are logged out at once.`)) {
                  remove.mutate(m.id, { onSuccess: () => toast({ title: `Removed ${m.name}` }) })
                }
              }}
            >
              Remove
            </button>
          )}
        </div>
      ) : (
        <span className="rounded-full bg-black/5 px-2.5 py-0.5 text-sm">{ROLE_LABEL[m.role]}</span>
      )}
    </li>
  )
}

function InviteForm({ onCreated }: { onCreated: (invite: CreatedInvite) => void }) {
  const create = useCreateInvite()
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<Role>('EDITOR')
  return (
    <form
      aria-label="Invite someone"
      className="flex flex-wrap items-end gap-3 rounded-xl border border-black/10 bg-surface p-5"
      onSubmit={(e) => {
        e.preventDefault()
        create.mutate(
          { email, role },
          {
            onSuccess: (invite) => {
              setEmail('')
              onCreated(invite)
            },
          },
        )
      }}
    >
      <div className="min-w-56 flex-1">
        <label htmlFor="invite-email" className="text-sm font-medium">
          Invite by email
        </label>
        <input
          id="invite-email"
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="invite-role" className="text-sm font-medium">
          Role
        </label>
        <select id="invite-role" value={role} onChange={(e) => setRole(e.target.value as Role)} className={inputClass}>
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABEL[r]}
            </option>
          ))}
        </select>
      </div>
      <button type="submit" disabled={create.isPending} className={primaryButton}>
        {create.isPending ? 'Creating…' : 'Create invite link'}
      </button>
      {create.error && (
        <p role="alert" className="w-full text-sm text-down-text">
          {errorMessage(create.error)}
        </p>
      )}
    </form>
  )
}

/** The link is shown once: only a hash of its token is stored. */
function InviteLink({ invite, onDone }: { invite: CreatedInvite; onDone: () => void }) {
  const link = `${window.location.origin}/invite/${invite.token}`
  return (
    <div role="status" className="space-y-2 rounded-xl border border-black/10 bg-surface p-5 text-sm">
      <p className="font-medium">
        Invite link for {invite.email} ({ROLE_LABEL[invite.role]})
      </p>
      <p className="text-ink-muted">
        Send it to them yourself. It works once, until {formatDateTime(invite.expiresAt)}, and is not shown again.
      </p>
      <code className="block break-all rounded-lg bg-page px-3 py-2" data-invite-link>
        {link}
      </code>
      <div className="flex gap-2">
        <button
          type="button"
          className={secondaryButton}
          onClick={() => void navigator.clipboard.writeText(link).then(() => toast({ title: 'Link copied' }))}
        >
          Copy link
        </button>
        <button type="button" className={secondaryButton} onClick={onDone}>
          Done
        </button>
      </div>
    </div>
  )
}

function PendingInvites() {
  const invites = useInvites(true)
  const revoke = useRevokeInvite()
  if (!invites.data?.length) return null
  return (
    <section aria-label="Pending invites" className="space-y-3">
      <h2 className="text-sm font-medium text-ink-muted">Pending invites</h2>
      <ul className="overflow-hidden rounded-xl border border-black/10 bg-surface">
        {invites.data.map((i) => (
          <li key={i.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-black/5 px-5 py-3 text-sm last:border-b-0">
            <span>
              {i.email} · {ROLE_LABEL[i.role]} · expires {formatDateTime(i.expiresAt)}
              {i.invitedBy && <span className="text-ink-muted"> · from {i.invitedBy}</span>}
            </span>
            <button type="button" className={secondaryButton} disabled={revoke.isPending} onClick={() => revoke.mutate(i.id)}>
              Revoke
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
