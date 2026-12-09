import { createFileRoute } from '@tanstack/react-router'
import { HrDashboard } from '@/features/hrms/dashboard'

export const Route = createFileRoute('/_authenticated/')({
  component: function WorkforceOverview() {
    const { session } = Route.useRouteContext()
    return <HrDashboard session={session} />
  },
})
