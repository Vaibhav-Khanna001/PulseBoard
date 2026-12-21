import { Link } from 'react-router'
import { EmptyState } from '../components/QueryState.tsx'

export function NotFoundPage({ title = 'Page not found' }: { title?: string }) {
  return (
    <EmptyState title={title}>
      <Link to="/" className="font-medium text-ink underline underline-offset-4">
        Back to all monitors
      </Link>
    </EmptyState>
  )
}
