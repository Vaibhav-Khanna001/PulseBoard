import { getToken, setToken } from './auth.ts'

/** An API failure with the server's validation messages kept as a list. */
export class ApiError extends Error {
  readonly status: number
  readonly messages: string[]

  constructor(status: number, messages: string[]) {
    super(messages.join('; '))
    this.name = 'ApiError'
    this.status = status
    this.messages = messages
  }

  get isClientError(): boolean {
    return this.status >= 400 && this.status < 500
  }
}

const UNREACHABLE = "Can't reach the PulseBoard API. It may be down or restarting."

/**
 * Calls the API through the relative /api path (proxied by Vite in
 * development and by Nginx in production). Throws ApiError on any non-2xx.
 */
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  if (init.body !== undefined) headers.set('content-type', 'application/json')
  const token = getToken()
  if (token) headers.set('authorization', `Bearer ${token}`)

  let res: Response
  try {
    res = await fetch(`/api${path}`, { ...init, headers })
  } catch {
    throw new ApiError(0, [UNREACHABLE])
  }

  // A rejected token (expired, or the password changed) logs the admin out.
  if (res.status === 401 && token) setToken(null)
  if (!res.ok) throw new ApiError(res.status, await readErrorMessages(res))
  if (res.status === 204) return undefined as T
  return (await res.json()) as T
}

/**
 * Nest's errors look like { statusCode, message, error }, where message is a
 * string or a list of validation messages. A 5xx without that JSON body came
 * from the proxy (Vite or Nginx), which means the API itself is unreachable.
 */
async function readErrorMessages(res: Response): Promise<string[]> {
  let body: unknown
  try {
    body = await res.json()
  } catch {
    return [res.status >= 500 ? UNREACHABLE : `Request failed (HTTP ${res.status})`]
  }
  if (typeof body === 'object' && body !== null && 'message' in body) {
    const { message } = body
    if (typeof message === 'string') return [message]
    if (Array.isArray(message)) return message.filter((m): m is string => typeof m === 'string')
  }
  return [`Request failed (HTTP ${res.status})`]
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong.'
}
