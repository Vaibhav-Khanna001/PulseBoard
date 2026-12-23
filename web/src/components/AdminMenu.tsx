import { useState, type FormEvent } from 'react'
import { setToken, useToken } from '../api/auth.ts'
import { errorMessage } from '../api/client.ts'
import { useAuthInfo, useLogin } from '../api/hooks.ts'
import { inputClass, primaryButton, secondaryButton } from '../lib/styles.ts'

/** Log in / log out in the header. Hidden when the server has auth turned off. */
export function AdminMenu() {
  const info = useAuthInfo()
  const token = useToken()
  const login = useLogin()
  const [open, setOpen] = useState(false)
  const [password, setPassword] = useState('')

  if (!info.data?.required) return null
  if (token) {
    return (
      <button type="button" className={`${secondaryButton} py-1.5`} onClick={() => setToken(null)}>
        Log out
      </button>
    )
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    login.mutate(password, {
      onSuccess: () => {
        setOpen(false)
        setPassword('')
      },
    })
  }

  return (
    <div className="relative">
      <button
        type="button"
        className={`${secondaryButton} py-1.5`}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        Admin login
      </button>
      {open && (
        <form
          onSubmit={onSubmit}
          className="absolute right-0 top-full mt-2 w-72 rounded-xl border border-black/10 bg-surface p-4 shadow-lg"
        >
          <label htmlFor="admin-password" className="text-sm font-medium">
            Admin password
          </label>
          <input
            id="admin-password"
            type="password"
            autoComplete="current-password"
            autoFocus
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={inputClass}
          />
          {login.error && (
            <p role="alert" className="mt-2 text-sm text-down-text">
              {errorMessage(login.error)}
            </p>
          )}
          <button type="submit" disabled={login.isPending} className={`${primaryButton} mt-3 w-full`}>
            {login.isPending ? 'Logging in…' : 'Log in'}
          </button>
          <p className="mt-2 text-xs text-ink-muted">Anyone can look around; changes need the admin password.</p>
        </form>
      )}
    </div>
  )
}
