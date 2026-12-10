import { createFileRoute } from '@tanstack/react-router'
import { AttendancePage } from '@/features/hrms/modules/attendance'

export const Route = createFileRoute('/_authenticated/attendance')({
  validateSearch: (search: Record<string, unknown>): { tab?: string } => ({
    tab: typeof search.tab === 'string' ? search.tab : undefined,
  }),
  component: AttendancePage,
})
