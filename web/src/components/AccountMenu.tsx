import { useState, type FormEvent } from 'react'
import { setToken, useToken } from '../api/auth.ts'
import { errorMessage } from '../api/client.ts'
import { useAuthInfo, useLogin, useMe } from '../api/hooks.ts'
import { ROLE_LABEL } from '../lib/format.ts'
import { inputClass, primaryButton, secondaryButton } from '../lib/styles.ts'

/** Log in / log out in the header. Hidden when the server has auth turned off. */
export function AccountMenu() {
  const info = useAuthInfo()
  const token = useToken()
  const me = useMe()
  const login = useLogin()
  const [open, setOpen] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')

  if (!info.data?.required) return null
  if (token) {
    return (
      <div className="flex items-center gap-3">
        {me.data && (
          <p className="hidden text-right text-xs leading-tight md:block">
            <span className="block font-medium text-ink">{me.data.name}</span>
            <span className="text-ink-muted">{ROLE_LABEL[me.data.role]}</span>
          </p>
        )}
        <button type="button" className={`${secondaryButton} py-1.5`} onClick={() => setToken(null)}>
          Log out
        </button>
      </div>
    )
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    login.mutate(
      { email, password },
      {
        onSuccess: () => {
          setOpen(false)
          setPassword('')
        },
      },
    )
  }

  return (
    <div className="relative">
      <button
        type="button"
        className={`${secondaryButton} py-1.5`}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        Log in
      </button>
      {open && (
        <form
          aria-label="Log in"
          onSubmit={onSubmit}
          className="absolute right-0 top-full mt-2 w-72 space-y-3 rounded-xl border border-black/10 bg-surface p-4 shadow-lg"
        >
          <div>
            <label htmlFor="login-email" className="text-sm font-medium">
              Email
            </label>
            <input
              id="login-email"
              type="email"
              autoComplete="username"
              autoFocus
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="login-password" className="text-sm font-medium">
              Password
            </label>
            <input
              id="login-password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={inputClass}
            />
          </div>
          {login.error && (
            <p role="alert" className="text-sm text-down-text">
              {errorMessage(login.error)}
            </p>
          )}
          <button type="submit" disabled={login.isPending} className={`${primaryButton} w-full`}>
            {login.isPending ? 'Logging in…' : 'Log in'}
          </button>
          <p className="text-xs text-ink-muted">Anyone can look around; changes need an account.</p>
        </form>
      )}
    </div>
  )
}
