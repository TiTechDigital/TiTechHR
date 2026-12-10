import { createFileRoute } from '@tanstack/react-router'
import { OrganizationPage } from '@/features/hrms/modules/pages'

export const Route = createFileRoute('/_authenticated/organization')({
  validateSearch: (search: Record<string, unknown>): { tab?: string } => ({
    tab: typeof search.tab === 'string' ? search.tab : undefined,
  }),
  component: OrganizationPage,
})
