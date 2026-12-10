import { createFileRoute } from '@tanstack/react-router'
import { PayrollPage } from '@/features/hrms/modules/payroll'

export const Route = createFileRoute('/_authenticated/payroll')({
  validateSearch: (search: Record<string, unknown>): { tab?: string } => ({
    tab: typeof search.tab === 'string' ? search.tab : undefined,
  }),
  component: PayrollPage,
})
