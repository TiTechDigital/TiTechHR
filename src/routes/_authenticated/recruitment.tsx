import { createFileRoute } from '@tanstack/react-router'
import { RecruitmentPage } from '@/features/hrms/modules/recruitment'

export const Route = createFileRoute('/_authenticated/recruitment')({
  validateSearch: (search: Record<string, unknown>): { tab?: string } => ({
    tab: typeof search.tab === 'string' ? search.tab : undefined,
  }),
  component: RecruitmentPage,
})
