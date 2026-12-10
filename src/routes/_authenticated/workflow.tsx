import { createFileRoute } from '@tanstack/react-router'
import { WorkflowPage } from '@/features/hrms/modules/workflow'

export const Route = createFileRoute('/_authenticated/workflow')({
  validateSearch: (search: Record<string, unknown>): { tab?: string } => ({
    tab: typeof search.tab === 'string' ? search.tab : undefined,
  }),
  component: WorkflowPage,
})
