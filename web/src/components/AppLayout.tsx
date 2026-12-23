import { Link, NavLink, Outlet } from 'react-router'
import { REFRESH_MS, useApiReachable } from '../api/hooks.ts'
import { statusToast, useLiveEvents, useLiveMode } from '../api/live.ts'
import { AccountMenu } from './AccountMenu.tsx'
import { Logo } from './Logo.tsx'
import { toast } from '../lib/toast.ts'
import { ThemeToggle } from './ThemeToggle.tsx'
import { Toaster } from './Toaster.tsx'
import { WakeUpNotice } from './WakeUpNotice.tsx'

const navLink = ({ isActive }: { isActive: boolean }) =>
  `whitespace-nowrap rounded-md px-2 py-1.5 text-sm font-medium sm:px-3 ${isActive ? 'bg-black/5 text-ink' : 'text-ink-muted hover:text-ink'}`

/** Shell for the operator views. The public status page deliberately has none of this. */
export function AppLayout() {
  const reachable = useApiReachable()
  const live = useLiveMode() === 'live'
  useLiveEvents((e) => {
    const title = statusToast(e)
    if (title) toast({ title, status: e.status, href: `/monitors/${e.monitorId}` })
  })
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-10 border-b border-black/10 bg-surface/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4 sm:gap-6 sm:px-6">
          <Link to="/" aria-label="PulseBoard home" className="flex shrink-0 items-center gap-2 font-semibold tracking-tight">
            <Logo />
            <span className="hidden sm:inline">PulseBoard</span>
          </Link>
          {/* On a phone the links scroll sideways rather than push the account controls off screen. */}
          <nav className="flex min-w-0 items-center gap-1 overflow-x-auto" aria-label="Main">
            <NavLink to="/" end className={navLink}>
              Monitors
            </NavLink>
            <NavLink to="/maintenance" className={navLink}>
              Maintenance
            </NavLink>
            <NavLink to="/channels" className={navLink}>
              Alerts
            </NavLink>
            <NavLink to="/team" className={navLink}>
              Team
            </NavLink>
            <a href="/status" target="_blank" rel="noreferrer" className={navLink({ isActive: false })}>
              Status page ↗
            </a>
            <a href="/api/docs" target="_blank" rel="noreferrer" className={`${navLink({ isActive: false })} hidden sm:inline`}>
              API docs ↗
            </a>
          </nav>
          <div className="ml-auto flex shrink-0 items-center gap-2 sm:gap-4">
            <p className="hidden items-center gap-2 text-xs text-ink-muted sm:flex" role="status">
              <span className={`size-1.5 rounded-full ${reachable ? 'bg-up' : 'animate-pulse bg-down'}`} aria-hidden="true" />
              {!reachable ? 'Reconnecting to the API…' : live ? 'Live' : `Refreshes every ${REFRESH_MS / 1000}s`}
            </p>
            <ThemeToggle />
            <AccountMenu />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <WakeUpNotice />
        <Outlet />
      </main>
      <Toaster />
    </div>
  )
}
