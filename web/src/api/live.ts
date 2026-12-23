import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useSyncExternalStore } from 'react'
import type { MonitorStatus } from './types.ts'

/** How often live views poll when the event stream is not available. */
export const REFRESH_MS = 10_000
/** While the stream is live, a slow safety poll still catches changes no check announces (a pause, an edit). */
const LIVE_SAFETY_MS = 60_000
/** The server pings every 20 s; this long without any message means the stream is stuck (a buffering proxy). */
const STALE_MS = 45_000
/** After a stuck stream, wait this long before trying the stream again. */
const RETRY_MS = 60_000
/**
 * Same-origin by default. A host whose proxy buffers streams (Render's static-site
 * rewrite) sets VITE_EVENTS_URL at build time to the API's own /api/events URL.
 */
const EVENTS_URL: string = import.meta.env.VITE_EVENTS_URL || '/api/events'
/** Query keys whose data changes when monitors are checked. */
const LIVE_KEYS = new Set(['monitors', 'status', 'maintenance'])

/** GET /api/events `check` event: a status change carries previousStatus. */
export interface CheckEvent {
  type: 'check'
  monitorId: string
  name: string
  status: MonitorStatus
  previousStatus?: MonitorStatus
}

/** live: the event stream is delivering. polling: it is not, so views poll every 10 s. */
export type LiveMode = 'connecting' | 'live' | 'polling'

let mode: LiveMode = 'connecting'
const listeners = new Set<() => void>()
function setMode(next: LiveMode) {
  if (mode === next) return
  mode = next
  for (const l of listeners) l()
}

export function useLiveMode(): LiveMode {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => mode,
  )
}

/** For `refetchInterval`: poll slowly while the stream is live, every 10 s otherwise. */
export const refreshInterval = (): number => (mode === 'live' ? LIVE_SAFETY_MS : REFRESH_MS)

/**
 * Subscribes to /api/events while mounted. Each event refetches the live queries
 * (at most once a second); status changes also go to `onStatusChange`. The page
 * counts as live only once events actually arrive, so a proxy that buffers the
 * stream degrades to polling instead of to a frozen page.
 */
export function useLiveEvents(onStatusChange?: (event: CheckEvent) => void): void {
  const queryClient = useQueryClient()
  const onChange = useRef(onStatusChange)
  useEffect(() => {
    onChange.current = onStatusChange
  })

  useEffect(() => {
    if (typeof EventSource === 'undefined') {
      setMode('polling')
      return
    }
    let source: EventSource | null = null
    let watchdog: ReturnType<typeof setTimeout> | undefined
    let retry: ReturnType<typeof setTimeout> | undefined
    let pending: ReturnType<typeof setTimeout> | undefined

    const refresh = () => {
      pending ??= setTimeout(() => {
        pending = undefined
        void queryClient.invalidateQueries({ predicate: (q) => LIVE_KEYS.has(String(q.queryKey[0])) })
      }, 1000)
    }
    const fallBack = () => {
      // Leaving live mode: refetch now, so polling resumes at once rather than after the slow safety interval.
      if (mode === 'live') refresh()
      setMode('polling')
    }
    const alive = () => {
      clearTimeout(watchdog)
      watchdog = setTimeout(() => {
        source?.close()
        fallBack()
        retry = setTimeout(open, RETRY_MS)
      }, STALE_MS)
    }
    const open = () => {
      source = new EventSource(EVENTS_URL)
      alive()
      source.addEventListener('ready', () => {
        setMode('live')
        alive()
        refresh()
      })
      source.addEventListener('ping', alive)
      source.addEventListener('check', (message) => {
        alive()
        refresh()
        const event = JSON.parse(String(message.data)) as CheckEvent
        if (event.previousStatus) onChange.current?.(event)
      })
      // EventSource reconnects by itself; until it does, poll.
      source.addEventListener('error', () => {
        fallBack()
        // An error reply (the API is down behind the proxy) closes the stream for good: try again later.
        if (source?.readyState === EventSource.CLOSED) {
          clearTimeout(watchdog)
          retry = setTimeout(open, RETRY_MS)
        }
      })
    }

    open()
    return () => {
      source?.close()
      for (const t of [watchdog, retry, pending]) clearTimeout(t)
      setMode('connecting')
    }
  }, [queryClient])
}

/** "Payments API is down" for a status change; null for changes not worth a toast (first checks). */
export function statusToast(e: CheckEvent): string | null {
  if (e.previousStatus === 'PENDING' || e.previousStatus === undefined) return null
  if (e.status === 'DOWN') return `${e.name} is down`
  if (e.status === 'DEGRADED') return `${e.name} is responding slowly`
  if (e.status === 'UP') return e.previousStatus === 'DOWN' ? `${e.name} recovered` : `${e.name} is responding normally`
  return null
}
