import { createFileRoute } from '@tanstack/react-router'
import { ExpensesPage } from '@/features/hrms/modules/pages'

export const Route = createFileRoute('/_authenticated/expenses')({
  validateSearch: (search: Record<string, unknown>): { tab?: string } => ({
    tab: typeof search.tab === 'string' ? search.tab : undefined,
  }),
  component: ExpensesPage,
})
