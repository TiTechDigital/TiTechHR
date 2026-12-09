import { useQuery } from '@tanstack/react-query'
import {
  Building2,
  CalendarDays,
  Clock3,
  FileClock,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Main } from '@/components/layout/main'
import { api, type Session } from './api'

type Counts = {
  total: number
  active: number
  inactive: number
  new_hires: number
  expiring_contracts?: number
  clocked_in: number
  pending_leave?: number
}
const metrics = [
  { key: 'total', label: 'Total employees', icon: Users },
  { key: 'active', label: 'Active employees', icon: UserCheck },
  { key: 'inactive', label: 'Inactive employees', icon: UserMinus },
  { key: 'new_hires', label: 'Hired in the last 30 days', icon: UserPlus },
  { key: 'clocked_in', label: 'Currently clocked in', icon: Clock3 },
  {
    key: 'pending_leave',
    label: 'Pending leave approvals',
    icon: CalendarDays,
  },
  {
    key: 'expiring_contracts',
    label: 'Contracts ending within 30 days',
    icon: FileClock,
  },
] as const

export function HrDashboard({ session }: { session: Session }) {
  const counts = useQuery({
    queryKey: ['hrms', 'dashboard'],
    queryFn: () => api<Counts>('/dashboard'),
    enabled: session.access.employee_read,
  })
  return (
    <Main id='content' className='space-y-6'>
      <div>
        <h1 className='text-3xl font-semibold tracking-tight'>
          Workforce overview
        </h1>
        <p className='mt-1 text-sm text-muted-foreground'>
          Employee records you can access at {session.company_name}.
        </p>
      </div>
      {session.access.employee_read && counts.isError && (
        <div
          role='alert'
          className='flex flex-wrap items-center gap-3 text-sm text-destructive'
        >
          {counts.error.message}
          <Button variant='outline' onClick={() => void counts.refetch()}>
            Retry
          </Button>
        </div>
      )}
      {session.access.employee_read && !counts.isError && (
        <div className='grid gap-4 sm:grid-cols-2 xl:grid-cols-4'>
          {metrics
            .filter(
              ({ key }) =>
                (key !== 'expiring_contracts' ||
                  session.access.contract_read) &&
                (key !== 'pending_leave' || session.access.leave_review)
            )
            .map(({ key, label, icon: Icon }) => (
              <Card key={key}>
                <CardHeader>
                  <CardTitle className='flex items-center justify-between gap-2 text-sm font-medium'>
                    {label}
                    <Icon
                      className='size-4 shrink-0 text-muted-foreground'
                      aria-hidden
                    />
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {counts.data ? (
                    <p className='text-3xl font-semibold tabular-nums'>
                      {(counts.data[key] ?? 0).toLocaleString()}
                    </p>
                  ) : (
                    <Skeleton className='h-9 w-20' />
                  )}
                </CardContent>
              </Card>
            ))}
        </div>
      )}
      <Card>
        <CardHeader>
          <CardTitle className='flex items-center gap-2'>
            <Building2 className='size-4' aria-hidden />
            Company profile
          </CardTitle>
        </CardHeader>
        <CardContent>
          <dl className='grid gap-4 sm:grid-cols-3'>
            {[
              ['Country', session.country],
              ['Currency', session.currency],
              ['Time zone', session.time_zone],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className='text-sm text-muted-foreground'>{label}</dt>
                <dd className='font-medium'>{value}</dd>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>
    </Main>
  )
}
