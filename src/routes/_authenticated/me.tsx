import { createFileRoute } from '@tanstack/react-router'
import { PortalPage } from '@/features/hrms/modules/portal'

export const Route = createFileRoute('/_authenticated/me')({
  validateSearch: (search: Record<string, unknown>): { tab?: string } => ({
    tab: typeof search.tab === 'string' ? search.tab : undefined,
  }),
  component: PortalPage,
})
