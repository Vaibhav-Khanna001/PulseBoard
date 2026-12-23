import { useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { errorMessage } from '../api/client.ts'
import { useAcceptInvite, useInvitePreview } from '../api/hooks.ts'
import { EmptyState, Skeleton } from '../components/QueryState.tsx'
import { ROLE_LABEL } from '../lib/format.ts'
import { inputClass, primaryButton } from '../lib/styles.ts'
import { toast } from '../lib/toast.ts'

/** Where an invite link lands: choose a name and password, then you are logged in. */
export function InvitePage() {
  const { token = '' } = useParams()
  const preview = useInvitePreview(token)
  const accept = useAcceptInvite(token)
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')

  if (preview.isPending) return <Skeleton className="mx-auto h-72 max-w-md" />
  if (preview.isError) {
    return (
      <EmptyState title="This invite link is invalid or has expired">
        <p>Ask the person who invited you for a new link.</p>
      </EmptyState>
    )
  }

  return (
    <form
      aria-label="Accept invite"
      className="mx-auto max-w-md space-y-4 rounded-xl border border-black/10 bg-surface p-6"
      onSubmit={(e) => {
        e.preventDefault()
        accept.mutate(
          { name, password },
          {
            onSuccess: ({ user }) => {
              toast({ title: `Welcome, ${user.name}` })
              void navigate('/', { replace: true })
            },
          },
        )
      }}
    >
      <title>Join PulseBoard</title>
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Join PulseBoard</h1>
        <p className="mt-1 text-sm text-ink-muted">
          You were invited as <strong className="text-ink">{ROLE_LABEL[preview.data.role].toLowerCase()}</strong>{' '}
          with {preview.data.email}.
        </p>
      </div>
      <div>
        <label htmlFor="join-name" className="text-sm font-medium">
          Your name
        </label>
        <input
          id="join-name"
          required
          maxLength={100}
          autoComplete="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="join-password" className="text-sm font-medium">
          Password
        </label>
        <input
          id="join-password"
          type="password"
          required
          minLength={10}
          autoComplete="new-password"
          aria-describedby="join-password-hint"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className={inputClass}
        />
        <p id="join-password-hint" className="mt-1 text-xs text-ink-muted">
          At least 10 characters.
        </p>
      </div>
      {accept.error && (
        <p role="alert" className="text-sm text-down-text">
          {errorMessage(accept.error)}
        </p>
      )}
      <button type="submit" disabled={accept.isPending} className={`${primaryButton} w-full`}>
        {accept.isPending ? 'Creating your account…' : 'Create account'}
      </button>
    </form>
  )
}
