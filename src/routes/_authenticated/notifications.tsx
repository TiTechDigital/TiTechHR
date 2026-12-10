import { createFileRoute } from '@tanstack/react-router'
import { NotificationsPage } from '@/features/hrms/modules/notifications'

export const Route = createFileRoute('/_authenticated/notifications')({
  validateSearch: (search: Record<string, unknown>): { tab?: string } => ({
    tab: typeof search.tab === 'string' ? search.tab : undefined,
  }),
  component: NotificationsPage,
})
