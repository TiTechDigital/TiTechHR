import { createFileRoute } from '@tanstack/react-router'
import { LifecyclePage } from '@/features/hrms/modules/lifecycle'

export const Route = createFileRoute('/_authenticated/lifecycle')({
  validateSearch: (search: Record<string, unknown>): { tab?: string } => ({
    tab: typeof search.tab === 'string' ? search.tab : undefined,
  }),
  component: LifecyclePage,
})
