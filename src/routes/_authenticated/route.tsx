import { createFileRoute, redirect } from '@tanstack/react-router'
import { ApiError, api, type Session } from '@/features/hrms/api'
import { HrLayout } from '@/features/hrms/layout'

export const Route = createFileRoute('/_authenticated')({
  beforeLoad: async () => {
    try {
      return { session: await api<Session>('/session') }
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
