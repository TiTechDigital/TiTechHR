import { createFileRoute } from '@tanstack/react-router'
import { ApprovalsInbox } from '@/features/hrms/modules/approvals'

export const Route = createFileRoute('/_authenticated/approvals')({
  validateSearch: (search: Record<string, unknown>): { tab?: string } => ({
    tab: typeof search.tab === 'string' ? search.tab : undefined,
  }),
  component: ApprovalsInbox,
})
