import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { ApiError } from '../api/client.ts'
import { useCreateMonitor, useUpdateMonitor } from '../api/hooks.ts'
import { MONITOR_METHODS, type Monitor, type MonitorInput, type MonitorMethod } from '../api/types.ts'
import { alertChannelLabel } from '../lib/format.ts'
import { primaryButton, secondaryButton } from '../lib/styles.ts'

interface FormValues {
  name: string
  url: string
  method: MonitorMethod
  intervalSeconds: string
  timeoutMs: string
  failureThreshold: string
  expectedStatus: string
  isPublic: boolean
  /** A new webhook URL; blank keeps the saved one when editing. */
  webhookUrl: string
  removeWebhook: boolean
}

const DEFAULTS: FormValues = {
  name: '',
  url: '',
  method: 'GET',
  intervalSeconds: '60',
  timeoutMs: '5000',
  failureThreshold: '2',
  expectedStatus: '',
  isPublic: true,
  webhookUrl: '',
  removeWebhook: false,
}

function fromMonitor(m: Monitor): FormValues {
  return {
    name: m.name,
    url: m.url,
    method: m.method,
    intervalSeconds: String(m.intervalSeconds),
    timeoutMs: String(m.timeoutMs),
    failureThreshold: String(m.failureThreshold),
    expectedStatus: m.expectedStatus === null ? '' : String(m.expectedStatus),
    isPublic: m.isPublic,
    // The API never returns the saved URL (it contains a secret), so the field starts blank.
    webhookUrl: '',
    removeWebhook: false,
  }
}

function toInput(v: FormValues): MonitorInput {
  const webhookUrl = v.webhookUrl.trim()
  return {
    name: v.name,
    url: v.url,
    method: v.method,
    intervalSeconds: Number(v.intervalSeconds),
    timeoutMs: Number(v.timeoutMs),
    failureThreshold: Number(v.failureThreshold),
    expectedStatus: v.expectedStatus.trim() === '' ? null : Number(v.expectedStatus),
    isPublic: v.isPublic,
    // A new URL replaces the saved one; "turn off" sends null; otherwise leave it as it is.
    ...(webhookUrl ? { webhookUrl } : v.removeWebhook ? { webhookUrl: null } : {}),
  }
}

/**
 * Create or edit a monitor in a modal dialog. Mount it to open it and unmount
 * it to close it, so every opening starts from fresh values.
 *
 * Validation rules live once, on the server: the form is `noValidate` and
 * shows the API's messages as they come back.
 */
export function MonitorForm({
  monitor,
  onClose,
  onSaved,
}: {
  monitor?: Monitor
  onClose: () => void
  onSaved?: (monitor: Monitor) => void
}) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const [values, setValues] = useState<FormValues>(() => (monitor ? fromMonitor(monitor) : DEFAULTS))
  const create = useCreateMonitor()
  const update = useUpdateMonitor(monitor?.id ?? '')
  const mutation = monitor ? update : create

  useEffect(() => {
    const dialog = dialogRef.current
    if (dialog && !dialog.open) dialog.showModal()
    return () => dialog?.close()
  }, [])

  const set = <K extends keyof FormValues>(key: K, value: FormValues[K]) =>
    setValues((v) => ({ ...v, [key]: value }))

  const submit = (e: FormEvent) => {
    e.preventDefault()
    mutation.mutate(toInput(values), {
      onSuccess: (saved) => {
        onSaved?.(saved)
        onClose()
      },
    })
  }

  const errors = mutation.error instanceof ApiError ? mutation.error.messages : mutation.error ? [mutation.error.message] : []

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose() // click on the backdrop
      }}
      className="m-auto w-full max-w-lg rounded-2xl bg-surface p-0 text-ink shadow-xl backdrop:bg-black/40"
    >
      <form noValidate onSubmit={submit} className="space-y-5 p-6">
        <div>
          <h2 id={titleId} className="text-lg font-semibold">
            {monitor ? 'Edit monitor' : 'Add monitor'}
          </h2>
          <p className="mt-1 text-sm text-ink-muted">
            PulseBoard requests this URL on a schedule and records whether it answered in time.
          </p>
        </div>

        {errors.length > 0 && (
          <div role="alert" className="rounded-lg border border-down/30 bg-down/5 p-3 text-sm">
            <p className="font-medium">Please fix the following:</p>
            <ul className="mt-1 list-disc pl-5 text-ink-muted">
              {errors.map((message) => (
                <li key={message}>{message}</li>
              ))}
            </ul>
          </div>
        )}

        <Field label="Name">
          {(id) => (
            <input
              id={id}
              name="name"
              autoFocus
              value={values.name}
              onChange={(e) => set('name', e.target.value)}
              placeholder="Checkout API"
              className={inputClass}
            />
          )}
        </Field>

        <div className="grid grid-cols-[1fr_6rem] gap-3">
          <Field label="URL">
            {(id) => (
              <input
                id={id}
                name="url"
                inputMode="url"
                value={values.url}
                onChange={(e) => set('url', e.target.value)}
                placeholder="https://api.example.com/health"
                className={inputClass}
              />
            )}
          </Field>
          <Field label="Method">
            {(id) => (
              <select
                id={id}
                name="method"
                value={values.method}
                onChange={(e) => set('method', e.target.value as MonitorMethod)}
                className={inputClass}
              >
                {MONITOR_METHODS.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            )}
          </Field>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <NumberField label="Check every (seconds)" name="intervalSeconds" min={10} max={3600} value={values.intervalSeconds} onChange={(v) => set('intervalSeconds', v)} />
          <NumberField label="Timeout (ms)" name="timeoutMs" min={1000} max={30000} step={500} value={values.timeoutMs} onChange={(v) => set('timeoutMs', v)} />
          <NumberField label="Failures before down" name="failureThreshold" min={1} max={10} value={values.failureThreshold} onChange={(v) => set('failureThreshold', v)} />
          <NumberField label="Expected status" name="expectedStatus" min={100} max={599} placeholder="Any below 400" value={values.expectedStatus} onChange={(v) => set('expectedStatus', v)} />
        </div>

        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="isPublic"
            checked={values.isPublic}
            onChange={(e) => set('isPublic', e.target.checked)}
            className="size-4 accent-ink"
          />
          Show on the public status page
        </label>

        <WebhookField
          savedChannel={monitor?.alertChannel ?? null}
          value={values.webhookUrl}
          remove={values.removeWebhook}
          onChange={(v) => set('webhookUrl', v)}
          onRemoveChange={(v) => set('removeWebhook', v)}
        />

        <div className="flex justify-end gap-2 border-t border-black/10 pt-4">
          <button type="button" onClick={onClose} className={secondaryButton}>
            Cancel
          </button>
          <button type="submit" disabled={mutation.isPending} className={primaryButton}>
            {mutation.isPending ? 'Saving…' : monitor ? 'Save changes' : 'Create monitor'}
          </button>
        </div>
      </form>
    </dialog>
  )
}

function WebhookField({
  savedChannel,
  value,
  remove,
  onChange,
  onRemoveChange,
}: {
  savedChannel: Monitor['alertChannel']
  value: string
  remove: boolean
  onChange: (value: string) => void
  onRemoveChange: (value: boolean) => void
}) {
  const hintId = useId()
  return (
    <div className="space-y-2 border-t border-black/10 pt-4">
      <Field label="Alert webhook (optional)">
        {(id) => (
          <input
            id={id}
            name="webhookUrl"
            inputMode="url"
            autoComplete="off"
            aria-describedby={hintId}
            value={value}
            disabled={remove}
            onChange={(e) => onChange(e.target.value)}
            placeholder={
              savedChannel === 'webhook'
                ? 'A webhook is saved. Paste a URL to replace it'
                : savedChannel
                  ? `${alertChannelLabel(savedChannel)} webhook is saved. Paste a URL to replace it`
                  : 'https://hooks.slack.com/services/…'
            }
            className={inputClass}
          />
        )}
      </Field>
      <p id={hintId} className="text-xs text-ink-muted">
        A Slack or Discord incoming webhook, or any URL that accepts JSON. PulseBoard posts to it when an incident opens and
        when it resolves.
      </p>
      {savedChannel && (
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="removeWebhook"
            checked={remove}
            onChange={(e) => onRemoveChange(e.target.checked)}
            className="size-4 accent-ink"
          />
          Turn off alerts for this monitor
        </label>
      )}
    </div>
  )
}

const inputClass =
  'mt-1 block w-full rounded-lg border border-black/15 bg-surface px-3 py-2 text-sm placeholder:text-ink-muted/60 focus:border-ink focus:outline-none'

function Field({ label, children }: { label: string; children: (id: string) => ReactNode }) {
  const id = useId()
  return (
    <div>
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {children(id)}
    </div>
  )
}

function NumberField({
  label,
  name,
  value,
  onChange,
  min,
  max,
  step,
  placeholder,
}: {
  label: string
  name: string
  value: string
  onChange: (value: string) => void
  min: number
  max: number
  step?: number
  placeholder?: string
}) {
  return (
    <Field label={label}>
      {(id) => (
        <input
          id={id}
          name={name}
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          step={step}
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          className={inputClass}
        />
      )}
    </Field>
  )
}
