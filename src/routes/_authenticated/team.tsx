import { createFileRoute } from '@tanstack/react-router'
import { TeamPage } from '@/features/hrms/modules/team'

export const Route = createFileRoute('/_authenticated/team')({
  validateSearch: (search: Record<string, unknown>): { tab?: string } => ({
    tab: typeof search.tab === 'string' ? search.tab : undefined,
  }),
  component: TeamPage,
})
