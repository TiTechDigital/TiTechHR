import { createFileRoute, redirect } from '@tanstack/react-router'
import { EmployeeProfile } from '@/features/hrms/profile'

export const Route = createFileRoute('/_authenticated/employees_/$employeeId')({
  beforeLoad: ({ context }) => {
    if (!context.session.access.employee_read) throw redirect({ to: '/403' })
  },
  component: function ProfilePage() {
    const { employeeId } = Route.useParams()
    const { session } = Route.useRouteContext()
    return <EmployeeProfile employeeId={employeeId} session={session} />
  },
})
