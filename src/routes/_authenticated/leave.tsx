import { createFileRoute } from '@tanstack/react-router'
import { LeavePage } from '@/features/hrms/modules/leave'

export const Route = createFileRoute('/_authenticated/leave')({
  validateSearch: (search: Record<string, unknown>): { tab?: string } => ({
    tab: typeof search.tab === 'string' ? search.tab : undefined,
  }),
  component: LeavePage,
})
