import { createFileRoute } from '@tanstack/react-router'
import { AssetsPage } from '@/features/hrms/modules/pages'

export const Route = createFileRoute('/_authenticated/assets')({
  validateSearch: (search: Record<string, unknown>): { tab?: string } => ({
    tab: typeof search.tab === 'string' ? search.tab : undefined,
  }),
  component: AssetsPage,
})
