import { createFileRoute, redirect } from '@tanstack/react-router'
import { EmployeeDirectory } from '@/features/hrms/employees'

export const Route = createFileRoute('/_authenticated/employees')({
  beforeLoad: ({ context }) => {
    if (!context.session.access.employee_read) throw redirect({ to: '/403' })
  },
  component: function Employees() {
    const { session } = Route.useRouteContext()
    return <EmployeeDirectory session={session} />
  },
})
