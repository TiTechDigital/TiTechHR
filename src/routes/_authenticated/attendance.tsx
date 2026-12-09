import { createFileRoute } from '@tanstack/react-router'
import { AttendancePage } from '@/features/hrms/attendance'

export const Route = createFileRoute('/_authenticated/attendance')({
  component: function AttendanceRoute() {
    const { session } = Route.useRouteContext()
    return <AttendancePage session={session} />
  },
})
