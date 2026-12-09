import { createFileRoute, redirect } from '@tanstack/react-router'
import { DepartmentDirectory } from '@/features/hrms/departments'

export const Route = createFileRoute('/_authenticated/departments')({
  beforeLoad: ({ context }) => {
    if (!context.session.access.employee_write) throw redirect({ to: '/403' })
  },
  component: function Departments() {
    const { session } = Route.useRouteContext()
    return <DepartmentDirectory session={session} />
  },
})
