import { useState } from 'react'
import { errorMessage } from '../api/client.ts'
import { useCanEdit, useCanView, useChannels, useCreateChannel, useDeleteChannel, useTestChannel } from '../api/hooks.ts'
import {
  ALERT_EVENT_GROUPS,
  CHANNEL_TYPES,
  type AlertEventGroup,
  type Channel,
  type ChannelType,
  type CreatedChannel,
} from '../api/types.ts'
import { EmptyState, ErrorPanel, Skeleton } from '../components/QueryState.tsx'
import { StatusDot } from '../components/StatusBadge.tsx'
import { CHANNEL_LABELS } from '../lib/format.ts'
import { dangerButton, inputClass, primaryButton, secondaryButton } from '../lib/styles.ts'
import { toast } from '../lib/toast.ts'

const EVENT_LABELS: Record<AlertEventGroup, string> = {
  incident: 'Down and recovered',
  degraded: 'Slow responses',
  slo: 'SLO burn rate',
}

const TARGET_PLACEHOLDER: Record<ChannelType, string> = {
  slack: 'https://hooks.slack.com/services/…',
  discord: 'https://discord.com/api/webhooks/…',
  teams: 'https://…logic.azure.com/workflows/…',
  webhook: 'https://example.com/pulseboard-alerts',
  email: 'oncall@example.com',
}

/** Where alerts go. Monitors pick channels in their form; one channel can serve many monitors. */
export function ChannelsPage() {
  const canEdit = useCanEdit()
  const canView = useCanView()
  const channels = useChannels(canView)
  const [creating, setCreating] = useState(false)
  const [created, setCreated] = useState<CreatedChannel | null>(null)

  return (
    <div className="space-y-6">
      <title>Notification channels · PulseBoard</title>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Notification channels</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Alerts are queued in the database and retried with backoff, so none are lost if a receiver is down.
          </p>
        </div>
        {canEdit && !creating && (
          <button type="button" className={primaryButton} onClick={() => setCreating(true)}>
            Add channel
          </button>
        )}
      </div>

      {creating && (
        <ChannelForm
          onDone={(channel) => {
            setCreating(false)
            if (channel?.signingSecret) setCreated(channel)
          }}
        />
      )}

      {created && (
        <div role="status" className="space-y-2 rounded-xl border border-black/10 bg-surface p-5 text-sm">
          <p className="font-medium">Signing secret for “{created.name}”</p>
          <p className="text-ink-muted">
            Copy it now: it is shown only once. Each request carries an <code>x-pulseboard-signature</code> header,
            an HMAC-SHA256 of the timestamp and body made with this secret.
          </p>
          <code className="block break-all rounded-lg bg-page px-3 py-2" data-signing-secret>
            {created.signingSecret}
          </code>
          <button type="button" className={secondaryButton} onClick={() => setCreated(null)}>
            Done
          </button>
        </div>
      )}

      {!canView ? (
        <EmptyState title="Log in to see notification channels" />
      ) : channels.isPending ? (
        <Skeleton className="h-40" />
      ) : !channels.data ? (
        <ErrorPanel title="Could not load channels" error={channels.error} />
      ) : channels.data.length === 0 ? (
        <EmptyState title="No channels yet" />
      ) : (
        <ul className="rounded-xl border border-black/10 bg-surface">
          {channels.data.map((c) => (
            <ChannelItem key={c.id} channel={c} />
          ))}
        </ul>
      )}
    </div>
  )
}

function ChannelItem({ channel: c }: { channel: Channel }) {
  const canEdit = useCanEdit()
  const test = useTestChannel(c.id)
  const remove = useDeleteChannel()
  const delivery = test.data
  return (
    <li className="space-y-2 border-b border-black/5 px-5 py-4 last:border-b-0" data-channel={c.name}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-medium">
            {c.name} <span className="text-sm font-normal text-ink-muted">· {CHANNEL_LABELS[c.type]}</span>
          </p>
          <p className="text-sm text-ink-muted">
            {c.targetHint} · {c.events.map((e) => EVENT_LABELS[e]).join(', ')} · {c.monitorCount}{' '}
            {c.monitorCount === 1 ? 'monitor' : 'monitors'}
          </p>
        </div>
        {canEdit && (<div className="flex gap-2">
          <button type="button" className={secondaryButton} disabled={test.isPending} onClick={() => test.mutate()}>
            {test.isPending ? 'Sending…' : 'Send test'}
          </button>
          <button
            type="button"
            className={dangerButton}
            disabled={remove.isPending}
            onClick={() => {
              if (confirm(`Delete "${c.name}"? Its monitors stop sending alerts there.`)) remove.mutate(c.id, { onSuccess: () => toast({ title: `Deleted ${c.name}` }) })
            }}
          >
            Delete
          </button>
        </div>)}
      </div>
      {delivery && !test.isPending && (
        <p role="status" className="flex items-center gap-2 rounded-lg bg-page px-3 py-2 text-sm">
          <StatusDot status={delivery.delivered ? 'UP' : 'DOWN'} />
          {delivery.delivered
            ? `Test alert delivered${delivery.statusCode !== null ? ` · HTTP ${delivery.statusCode}` : ''}`
            : `Test alert failed after ${delivery.attempts} ${delivery.attempts === 1 ? 'attempt' : 'attempts'}: ${delivery.error}`}
        </p>
      )}
      {(test.error ?? remove.error) && (
        <p role="alert" className="text-sm text-down-text">
          {errorMessage(test.error ?? remove.error)}
        </p>
      )}
    </li>
  )
}

function ChannelForm({ onDone }: { onDone: (created?: CreatedChannel) => void }) {
  const create = useCreateChannel()
  const [name, setName] = useState('')
  const [type, setType] = useState<ChannelType>('slack')
  const [target, setTarget] = useState('')
  const [events, setEvents] = useState<AlertEventGroup[]>([...ALERT_EVENT_GROUPS])

  return (
    <form
      noValidate
      aria-label="Add channel"
      className="space-y-4 rounded-xl border border-black/10 bg-surface p-5"
      onSubmit={(e) => {
        e.preventDefault()
        create.mutate({ name, type, target, events }, { onSuccess: (c) => onDone(c) })
      }}
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block text-sm sm:col-span-2">
          <span className="font-medium">Name</span>
          <input
            name="name"
            value={name}
            maxLength={100}
            placeholder="e.g. #oncall"
            onChange={(e) => setName(e.target.value)}
            className={`${inputClass} mt-1`}
          />
        </label>
        <label className="block text-sm">
          <span className="font-medium">Type</span>
          <select
            name="type"
            value={type}
            onChange={(e) => setType(e.target.value as ChannelType)}
            className={`${inputClass} mt-1`}
          >
            {CHANNEL_TYPES.map((t) => (
              <option key={t} value={t}>
                {CHANNEL_LABELS[t]}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm sm:col-span-3">
          <span className="font-medium">{type === 'email' ? 'Email address' : 'Webhook URL'}</span>
          <input
            name="target"
            value={target}
            autoComplete="off"
            inputMode={type === 'email' ? 'email' : 'url'}
            placeholder={TARGET_PLACEHOLDER[type]}
            onChange={(e) => setTarget(e.target.value)}
            className={`${inputClass} mt-1`}
          />
        </label>
      </div>
      <fieldset>
        <legend className="text-sm font-medium">Send</legend>
        <div className="mt-2 flex flex-wrap gap-4">
          {ALERT_EVENT_GROUPS.map((g) => (
            <label key={g} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="events"
                value={g}
                checked={events.includes(g)}
                onChange={(e) => setEvents((ev) => (e.target.checked ? [...ev, g] : ev.filter((x) => x !== g)))}
                className="size-4 accent-ink"
              />
              {EVENT_LABELS[g]}
            </label>
          ))}
        </div>
      </fieldset>
      {create.isError && (
        <p role="alert" className="text-sm text-down-text">
          {errorMessage(create.error)}
        </p>
      )}
      <div className="flex justify-end gap-2 border-t border-black/10 pt-4">
        <button type="button" className={secondaryButton} onClick={() => onDone()}>
          Cancel
        </button>
        <button type="submit" className={primaryButton} disabled={create.isPending}>
          {create.isPending ? 'Saving…' : 'Add channel'}
        </button>
      </div>
    </form>
  )
}
