import { createFileRoute, redirect } from '@tanstack/react-router'
import { ApiError, api, type Session } from '@/features/hrms/api'
import { HrLayout } from '@/features/hrms/layout'

export const Route = createFileRoute('/_authenticated')({
  beforeLoad: async ({ location }) => {
    try {
      const session = await api<Session>('/session')
      // An administrator-issued password must be replaced before anything else.
      if (
        session.must_change_password &&
        location.pathname !== '/settings/security'
      ) {
        throw redirect({ to: '/settings/security' })
      }
      return { session }
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        throw redirect({ to: '/sign-in' })
      }
      throw error
    }
  },
  component: function HrShell() {
    const { session } = Route.useRouteContext()
    return <HrLayout session={session} />
  },
})
