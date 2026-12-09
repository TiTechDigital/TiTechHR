import { createFileRoute } from '@tanstack/react-router'
import { LeavePage } from '@/features/hrms/leave/page'

export const Route = createFileRoute('/_authenticated/leave')({
  component: function LeaveRoute() {
    const { session } = Route.useRouteContext()
    return <LeavePage session={session} />
  },
})
