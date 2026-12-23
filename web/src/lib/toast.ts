import { useSyncExternalStore } from 'react'
import type { MonitorStatus } from '../api/types.ts'

export interface Toast {
  id: number
  title: string
  /** Shown as a status dot; plain confirmations have none. */
  status?: MonitorStatus
  href?: string
}

const SHOW_MS = 6_000
const MAX = 4
let toasts: Toast[] = []
let nextId = 1
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

export function dismiss(id: number) {
  toasts = toasts.filter((t) => t.id !== id)
  emit()
}

/** Shows a short message in the corner for 6 s. Callable from anywhere, no context needed. */
export function toast(t: Omit<Toast, 'id'>): void {
  const id = nextId++
  toasts = [...toasts, { ...t, id }].slice(-MAX)
  emit()
  setTimeout(() => dismiss(id), SHOW_MS)
}

export function useToasts(): Toast[] {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => toasts,
  )
}
