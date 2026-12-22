import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { ApiError } from '../api/client.ts'
import { useCreateMonitor, useUpdateMonitor } from '../api/hooks.ts'
import {
  DNS_RECORD_TYPES,
  MONITOR_METHODS,
  MONITOR_TYPES,
  type DnsRecordType,
  type Monitor,
  type MonitorInput,
  type MonitorMethod,
  type MonitorType,
} from '../api/types.ts'
import { alertChannelLabel } from '../lib/format.ts'
import { inputClass, primaryButton, secondaryButton } from '../lib/styles.ts'

/** Label in the type picker, and how the target field is asked for. */
const TYPE_INFO: Record<MonitorType, { label: string; target?: { label: string; placeholder: string } }> = {
  HTTP: { label: 'HTTP status', target: { label: 'URL', placeholder: 'https://api.example.com/health' } },
  KEYWORD: { label: 'Page contains text', target: { label: 'URL', placeholder: 'https://shop.example.com' } },
  JSON: { label: 'JSON value', target: { label: 'URL', placeholder: 'https://api.example.com/status.json' } },
  TCP: { label: 'TCP port', target: { label: 'Host and port', placeholder: 'db.example.com:5432' } },
  DNS: { label: 'DNS record', target: { label: 'Hostname', placeholder: 'example.com' } },
  TLS: { label: 'TLS certificate', target: { label: 'HTTPS URL', placeholder: 'https://example.com' } },
  HEARTBEAT: { label: 'Heartbeat (cron job)' },
}

const HTTP_TYPES: MonitorType[] = ['HTTP', 'KEYWORD', 'JSON']

interface FormValues {
  name: string
  type: MonitorType
  groupName: string
  keyword: string
  jsonPath: string
  jsonExpected: string
  dnsRecordType: DnsRecordType
  dnsExpected: string
  tlsMinDays: string
  url: string
  method: MonitorMethod
  intervalSeconds: string
  timeoutMs: string
  failureThreshold: string
  expectedStatus: string
  degradedThresholdMs: string
  sloTarget: string
  isPublic: boolean
  /** A new webhook URL; blank keeps the saved one when editing. */
  webhookUrl: string
  removeWebhook: boolean
}

const DEFAULTS: FormValues = {
  name: '',
  type: 'HTTP',
  groupName: '',
  keyword: '',
  jsonPath: '',
  jsonExpected: '',
  dnsRecordType: 'A',
  dnsExpected: '',
  tlsMinDays: '14',
  url: '',
  method: 'GET',
  intervalSeconds: '60',
  timeoutMs: '5000',
  failureThreshold: '2',
  expectedStatus: '',
  degradedThresholdMs: '',
  sloTarget: '',
  isPublic: true,
  webhookUrl: '',
  removeWebhook: false,
}

function fromMonitor(m: Monitor): FormValues {
  return {
    name: m.name,
    type: m.type,
    groupName: m.groupName ?? '',
    keyword: m.keyword ?? '',
    jsonPath: m.jsonPath ?? '',
    jsonExpected: m.jsonExpected ?? '',
    dnsRecordType: m.dnsRecordType ?? 'A',
    dnsExpected: m.dnsExpected ?? '',
    tlsMinDays: String(m.tlsMinDays ?? 14),
    url: m.url,
    method: m.method,
    intervalSeconds: String(m.intervalSeconds),
    timeoutMs: String(m.timeoutMs),
    failureThreshold: String(m.failureThreshold),
    expectedStatus: m.expectedStatus === null ? '' : String(m.expectedStatus),
    degradedThresholdMs: m.degradedThresholdMs === null ? '' : String(m.degradedThresholdMs),
    sloTarget: m.sloTarget === null ? '' : String(m.sloTarget),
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
    type: v.type,
    url: v.type === 'HEARTBEAT' ? '' : v.url,
    groupName: v.groupName.trim() || null,
    // Only the settings of the chosen type are sent.
    ...(v.type === 'KEYWORD' && { keyword: v.keyword }),
    ...(v.type === 'JSON' && { jsonPath: v.jsonPath, jsonExpected: v.jsonExpected }),
    ...(v.type === 'DNS' && { dnsRecordType: v.dnsRecordType, dnsExpected: v.dnsExpected.trim() || null }),
    ...(v.type === 'TLS' && { tlsMinDays: Number(v.tlsMinDays) }),
    method: v.method,
    intervalSeconds: Number(v.intervalSeconds),
    timeoutMs: Number(v.timeoutMs),
    failureThreshold: Number(v.failureThreshold),
    expectedStatus: v.expectedStatus.trim() === '' ? null : Number(v.expectedStatus),
    // Blank turns the setting off (null), on create and on edit alike.
    degradedThresholdMs:
      v.type === 'HEARTBEAT' || v.degradedThresholdMs.trim() === '' ? null : Number(v.degradedThresholdMs),
    sloTarget: v.sloTarget.trim() === '' ? null : Number(v.sloTarget),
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

  const target = TYPE_INFO[values.type].target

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
            PulseBoard checks the target on a schedule and records whether it answered in time.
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

        <div className="grid grid-cols-2 gap-3">
          <Field label="Check type">
            {(id) => (
              <select
                id={id}
                name="type"
                value={values.type}
                onChange={(e) => set('type', e.target.value as MonitorType)}
                className={inputClass}
              >
                {MONITOR_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {TYPE_INFO[t].label}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label="Group (optional)">
            {(id) => (
              <input
                id={id}
                name="groupName"
                value={values.groupName}
                onChange={(e) => set('groupName', e.target.value)}
                placeholder="Payments"
                className={inputClass}
              />
            )}
          </Field>
        </div>

        {target ? (
          <div className={values.type === 'HTTP' ? 'grid grid-cols-[1fr_6rem] gap-3' : ''}>
            <Field label={target.label}>
              {(id) => (
                <input
                  id={id}
                  name="url"
                  inputMode="url"
                  value={values.url}
                  onChange={(e) => set('url', e.target.value)}
                  placeholder={target.placeholder}
                  className={inputClass}
                />
              )}
            </Field>
            {values.type === 'HTTP' && (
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
            )}
          </div>
        ) : (
          <p className="rounded-lg bg-black/[0.03] p-3 text-sm text-ink-muted">
            Your job calls a secret ping URL each time it runs, and the monitor goes down when the
            pings stop. After saving, open the monitor to copy its ping URL.
          </p>
        )}

        {values.type === 'KEYWORD' && (
          <Field label="Text the page must contain">
            {(id) => (
              <input
                id={id}
                name="keyword"
                value={values.keyword}
                onChange={(e) => set('keyword', e.target.value)}
                placeholder="Add to cart"
                className={inputClass}
              />
            )}
          </Field>
        )}

        {values.type === 'JSON' && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="JSON path">
              {(id) => (
                <input
                  id={id}
                  name="jsonPath"
                  value={values.jsonPath}
                  onChange={(e) => set('jsonPath', e.target.value)}
                  placeholder="status.indicator"
                  className={inputClass}
                />
              )}
            </Field>
            <Field label="Expected value">
              {(id) => (
                <input
                  id={id}
                  name="jsonExpected"
                  value={values.jsonExpected}
                  onChange={(e) => set('jsonExpected', e.target.value)}
                  placeholder="none"
                  className={inputClass}
                />
              )}
            </Field>
          </div>
        )}

        {values.type === 'DNS' && (
          <div className="grid grid-cols-[6rem_1fr] gap-3">
            <Field label="Record">
              {(id) => (
                <select
                  id={id}
                  name="dnsRecordType"
                  value={values.dnsRecordType}
                  onChange={(e) => set('dnsRecordType', e.target.value as DnsRecordType)}
                  className={inputClass}
                >
                  {DNS_RECORD_TYPES.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              )}
            </Field>
            <Field label="Expected answer (optional)">
              {(id) => (
                <input
                  id={id}
                  name="dnsExpected"
                  value={values.dnsExpected}
                  onChange={(e) => set('dnsExpected', e.target.value)}
                  placeholder="Any answer"
                  className={inputClass}
                />
              )}
            </Field>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <NumberField
            label={values.type === 'HEARTBEAT' ? 'Expected every (seconds)' : 'Check every (seconds)'}
            name="intervalSeconds"
            min={10}
            max={86400}
            value={values.intervalSeconds}
            onChange={(v) => set('intervalSeconds', v)}
          />
          {values.type !== 'HEARTBEAT' && (
            <NumberField label="Timeout (ms)" name="timeoutMs" min={1000} max={30000} step={500} value={values.timeoutMs} onChange={(v) => set('timeoutMs', v)} />
          )}
          <NumberField label="Failures before down" name="failureThreshold" min={1} max={10} value={values.failureThreshold} onChange={(v) => set('failureThreshold', v)} />
          {HTTP_TYPES.includes(values.type) && (
            <NumberField label="Expected status" name="expectedStatus" min={100} max={599} placeholder="Any below 400" value={values.expectedStatus} onChange={(v) => set('expectedStatus', v)} />
          )}
          {values.type === 'TLS' && (
            <NumberField label="Warn when fewer days left" name="tlsMinDays" min={1} max={365} value={values.tlsMinDays} onChange={(v) => set('tlsMinDays', v)} />
          )}
          {values.type !== 'HEARTBEAT' && (
            <NumberField
              label="Degraded above (ms)"
              name="degradedThresholdMs"
              min={50}
              max={30000}
              step={50}
              placeholder="Off"
              value={values.degradedThresholdMs}
              onChange={(v) => set('degradedThresholdMs', v)}
            />
          )}
          <NumberField
            label="SLO target (%)"
            name="sloTarget"
            min={90}
            max={99.999}
            step="any"
            placeholder="None, e.g. 99.9"
            value={values.sloTarget}
            onChange={(v) => set('sloTarget', v)}
          />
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
  step?: number | 'any'
  placeholder?: string
}) {
  return (
    <Field label={label}>
      {(id) => (
        <input
          id={id}
          name={name}
          type="number"
          inputMode={step === 'any' ? 'decimal' : 'numeric'}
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
