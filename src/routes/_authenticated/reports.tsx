import { createFileRoute } from '@tanstack/react-router'
import { ReportsPage } from '@/features/hrms/modules/reports'

export const Route = createFileRoute('/_authenticated/reports')({
  validateSearch: (search: Record<string, unknown>): { tab?: string } => ({
    tab: typeof search.tab === 'string' ? search.tab : undefined,
  }),
  component: ReportsPage,
})
