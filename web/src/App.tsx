import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router'
import { AppLayout } from './components/AppLayout.tsx'
import { Skeleton } from './components/QueryState.tsx'
import { AuditPage } from './pages/AuditPage.tsx'
import { ChannelsPage } from './pages/ChannelsPage.tsx'
import { DashboardPage } from './pages/DashboardPage.tsx'
import { InvitePage } from './pages/InvitePage.tsx'
import { MaintenancePage } from './pages/MaintenancePage.tsx'
import { NotFoundPage } from './pages/NotFoundPage.tsx'
import { StatusHistoryPage } from './pages/StatusHistoryPage.tsx'
import { StatusPage } from './pages/StatusPage.tsx'
import { TeamPage } from './pages/TeamPage.tsx'

// The detail page is the only one that draws charts. Loading it on demand
// keeps Recharts out of the bundle for the dashboard and the public status page.
const MonitorDetailPage = lazy(() =>
  import('./pages/MonitorDetailPage.tsx').then((m) => ({ default: m.MonitorDetailPage })),
)

export default function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<DashboardPage />} />
        <Route
          path="monitors/:id"
          element={
            <Suspense fallback={<Skeleton className="h-96" />}>
              <MonitorDetailPage />
            </Suspense>
          }
        />
        <Route path="maintenance" element={<MaintenancePage />} />
        <Route path="channels" element={<ChannelsPage />} />
        <Route path="team" element={<TeamPage />} />
        <Route path="audit" element={<AuditPage />} />
        <Route path="invite/:token" element={<InvitePage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
      {/* The public status page stands alone, with no operator navigation, so it can be shared as-is. */}
      <Route path="status" element={<StatusPage />} />
      <Route path="status/history" element={<StatusHistoryPage />} />
    </Routes>
  )
}
