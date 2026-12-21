import { Route, Routes } from 'react-router'
import { AppLayout } from './components/AppLayout.tsx'
import { DashboardPage } from './pages/DashboardPage.tsx'
import { MonitorDetailPage } from './pages/MonitorDetailPage.tsx'
import { NotFoundPage } from './pages/NotFoundPage.tsx'
import { StatusPage } from './pages/StatusPage.tsx'

export default function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<DashboardPage />} />
        <Route path="monitors/:id" element={<MonitorDetailPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
      {/* The public status page stands alone, with no operator navigation, so it can be shared as-is. */}
      <Route path="status" element={<StatusPage />} />
    </Routes>
  )
}
