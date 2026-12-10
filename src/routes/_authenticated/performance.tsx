import { createFileRoute } from '@tanstack/react-router'
import { PerformancePage } from '@/features/hrms/modules/pages'

export const Route = createFileRoute('/_authenticated/performance')({
  validateSearch: (search: Record<string, unknown>): { tab?: string } => ({
    tab: typeof search.tab === 'string' ? search.tab : undefined,
  }),
  component: PerformancePage,
})
