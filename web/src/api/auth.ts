import { useSyncExternalStore } from 'react'

// The token from POST /api/auth/login, kept across reloads. It looks like
// "<user id>.<expiry ms>.<signature>", so its expiry can be read here.
const KEY = 'pulseboard.adminToken'
const listeners = new Set<() => void>()

export function getToken(): string | null {
  const token = localStorage.getItem(KEY)
  return token && Number(token.split('.')[1]) > Date.now() ? token : null
}

export function setToken(token: string | null): void {
  if (token) localStorage.setItem(KEY, token)
  else localStorage.removeItem(KEY)
  listeners.forEach((notify) => notify())
}

export function useToken(): string | null {
  return useSyncExternalStore((onChange) => {
    listeners.add(onChange)
    return () => listeners.delete(onChange)
  }, getToken)
}
