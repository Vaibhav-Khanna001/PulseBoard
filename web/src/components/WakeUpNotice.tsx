import { useApiReachable, useSlowRequest } from '../api/hooks.ts'

/** Explains a slow or failing first load, which on free hosting usually means the server is waking up. */
export function WakeUpNotice() {
  const reachable = useApiReachable()
  const slow = useSlowRequest()
  if (reachable && !slow) return null
  return (
    <p role="status" className="rounded-lg border border-black/10 bg-surface px-4 py-3 text-sm text-ink-muted">
      {reachable ? 'Still loading. ' : "Can't reach the API right now. "}
      If the demo server was asleep (free hosting sleeps when nobody is using it), it takes about a minute to wake
      up. This page keeps retrying on its own.
    </p>
  )
}
