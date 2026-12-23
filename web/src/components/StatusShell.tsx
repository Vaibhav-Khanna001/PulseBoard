import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { useLiveEvents } from '../api/live.ts'
import { Logo } from './Logo.tsx'
import { ThemeToggle } from './ThemeToggle.tsx'

/** Header and footer shared by the public pages: no operator navigation, so they can be shared as-is. */
export function StatusShell({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  useLiveEvents()
  return (
    <div className="min-h-screen">
      <title>{title}</title>
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <header className="flex items-center justify-between gap-4">
          <Link to="/status" className="flex items-center gap-2 text-lg font-semibold tracking-tight">
            <Logo />
            PulseBoard <span className="font-normal text-ink-muted">Status</span>
          </Link>
          {aside}
        </header>
        <main className="mt-8 space-y-6">{children}</main>
        <footer className="mt-10 flex flex-wrap items-center justify-center gap-x-2 text-xs text-ink-muted">
          Powered by PulseBoard · checks run continuously; this page updates live ·
          <ThemeToggle />
        </footer>
      </div>
    </div>
  )
}
