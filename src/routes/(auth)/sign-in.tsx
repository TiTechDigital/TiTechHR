import { z } from 'zod'
import { createFileRoute } from '@tanstack/react-router'
import { HrSignIn } from '@/features/hrms/sign-in'

const searchSchema = z.object({
  redirect: z.string().optional(),
})

export const Route = createFileRoute('/(auth)/sign-in')({
  component: HrSignIn,
  validateSearch: searchSchema,
})
