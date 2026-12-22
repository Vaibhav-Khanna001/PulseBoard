// Display helpers. The API sends ISO strings and plain numbers; formatting
// happens here, in the browser's locale and time zone.

import type { Monitor } from '../api/types.ts'

const DASH = '—'

export function formatMs(ms: number | null | undefined): string {
  if (ms == null) return DASH
  if (ms >= 1000) return `${Number((ms / 1000).toFixed(2))} s` // 5000 -> 5 s, 1250 -> 1.25 s
  return `${ms} ms`
}

export function formatPct(pct: number | null | undefined): string {
  if (pct == null) return DASH
  return Number.isInteger(pct) ? `${pct}%` : `${pct.toFixed(2)}%`
}

export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds))
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}m ${s % 60}s`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}h ${m % 60}m`
  return `${Math.floor(h / 24)}d ${h % 24}h`
}

export function timeAgo(iso: string | null | undefined, now: number = Date.now()): string {
  if (!iso) return 'never'
  const seconds = Math.round((now - new Date(iso).getTime()) / 1000)
  if (seconds < 5) return 'just now'
  if (seconds < 60) return `${seconds}s ago`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  return `${Math.floor(hours / 24)}d ago`
}

const timeFormat = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' })
const dateTimeFormat = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

export function formatTime(iso: string): string {
  return timeFormat.format(new Date(iso))
}

export function formatDateTime(iso: string): string {
  return dateTimeFormat.format(new Date(iso))
}

export function formatInterval(seconds: number): string {
  if (seconds < 60) return `${seconds}s`
  if (seconds % 3600 === 0) return `${seconds / 3600}h`
  return seconds % 60 === 0 ? `${seconds / 60}m` : formatDuration(seconds)
}

/** Short "what is checked" line for cards and headers, per monitor type. */
export function describeTarget(m: Pick<Monitor, 'type' | 'url' | 'method' | 'dnsRecordType'>): string {
  // The demo's simulated services run on the API itself (localhost); say so instead.
  const host = /^https?:\/\/localhost[:/]/.test(m.url) ? 'simulated service' : hostOf(m.url)
  switch (m.type) {
    case 'HTTP':
      return `${m.method} ${host}`
    case 'KEYWORD':
      return `Keyword on ${host}`
    case 'JSON':
      return `JSON value on ${host}`
    case 'TCP':
      return `TCP ${m.url}`
    case 'DNS':
      return `DNS ${m.dnsRecordType ?? 'A'} ${m.url}`
    case 'TLS':
      return `TLS certificate of ${host}`
    case 'HEARTBEAT':
      return 'Heartbeat from a job'
  }
}

export function hostOf(url: string): string {
  try {
    return new URL(url).host
  } catch {
    return url
  }
}

const ALERT_CHANNEL_LABELS = { slack: 'Slack', discord: 'Discord', webhook: 'a webhook' } as const

/** Where alerts go, for "alerts to …": "Slack", "Discord" or "a webhook". */
export function alertChannelLabel(channel: keyof typeof ALERT_CHANNEL_LABELS): string {
  return ALERT_CHANNEL_LABELS[channel]
}
