import { createFileRoute } from '@tanstack/react-router'
import { AdminPage } from '@/features/hrms/modules/admin'

export const Route = createFileRoute('/_authenticated/admin')({
  validateSearch: (search: Record<string, unknown>): { tab?: string } => ({
    tab: typeof search.tab === 'string' ? search.tab : undefined,
  }),
  component: AdminPage,
})
