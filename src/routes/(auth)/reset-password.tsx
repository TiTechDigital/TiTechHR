import { z } from 'zod'
import { createFileRoute } from '@tanstack/react-router'
import { ResetPasswordPage } from '@/features/hrms/auth/reset-password'

export const Route = createFileRoute('/(auth)/reset-password')({
  validateSearch: z.object({ token: z.string().optional() }),
  component: function Reset() {
    const { token } = Route.useSearch()
    return token ? (
      <ResetPasswordPage token={token} />
    ) : (
      <p className='p-8'>This reset link is missing its token.</p>
    )
  },
})
