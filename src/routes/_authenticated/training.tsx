import { createFileRoute } from '@tanstack/react-router'
import { TrainingPage } from '@/features/hrms/modules/pages'

export const Route = createFileRoute('/_authenticated/training')({
  validateSearch: (search: Record<string, unknown>): { tab?: string } => ({
    tab: typeof search.tab === 'string' ? search.tab : undefined,
  }),
  component: TrainingPage,
})
