import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { CalendarPlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { api } from '../api'
import { MonthCalendar, type CalendarEvent } from '../kit/calendar'
import { useAction, useEmployeeLookup, useRecords } from '../kit/hooks'
import { T } from '../kit/i18n'
import { ModuleTabs } from '../kit/module-tabs'
import { RecordDialog } from '../kit/record-form'
import { isHr, useCan, useSession } from '../kit/session'
import { Progress, Section, Select } from '../kit/ui'
import { ReportView } from './reports'

type Balance = {
  id: string
  name: string
  allocated: number
  taken: number
  pending: number
  available: number
}

export function BalanceCards({ employeeId }: { employeeId?: string }) {
  const year = new Date().getFullYear()
  const balances = useQuery({
    queryKey: ['hrms', 'balances', employeeId, year],
    queryFn: () =>
      api<Balance[]>(
        `/leave/balances/summary?year=${year}${employeeId ? `&employee=${employeeId}` : ''}`
      ),
  })
  if (balances.isPending) return <Skeleton className='h-24 w-full' />
  if (balances.isError)
    return (
      <p role='alert' className='text-sm text-destructive'>
        {balances.error.message}
      </p>
    )
  const tracked = balances.data.filter(
    (b) => b.allocated > 0 || b.taken > 0 || b.pending > 0
  )
  if (!tracked.length)
    return (
      <p className='text-sm text-muted-foreground'>
        <T>No leave has been allocated for</T> {year} <T>yet.</T>
      </p>
    )
  return (
    <div className='grid gap-3 sm:grid-cols-2 xl:grid-cols-4'>
      {tracked.map((b) => (
        <Card key={b.id}>
          <CardHeader className='pb-1'>
            <CardTitle className='text-sm font-medium'>{b.name}</CardTitle>
          </CardHeader>
          <CardContent className='space-y-2'>
            <p className='text-2xl font-semibold tabular-nums'>
              {b.available}{' '}
              <span className='text-sm font-normal text-muted-foreground'>
                <T>days left</T>
              </span>
            </p>
            <Progress
              value={
                b.allocated ? ((b.taken + b.pending) / b.allocated) * 100 : 0
              }
              aria-label={`${b.name} used`}
              className='h-1.5'
            />
            <p className='text-xs text-muted-foreground'>
              {b.allocated} <T>allocated ·</T> {b.taken} <T>taken ·</T>{' '}
              {b.pending} <T>pending</T>
            </p>
          </CardContent>
        </Card>
      ))}
    </div>
  )
}

function LeaveCalendar() {
  const requests = useRecords('leave_request', { page_size: 500 })
  const holidays = useRecords('holiday', { page_size: 500 })
  const employees = useEmployeeLookup()
  const [adding, setAdding] = useState<string | null>(null)
  const canRequest = useCan('leave_request').create
  const events: CalendarEvent[] = [
    ...(requests.data?.items ?? [])
      .filter((r) => ['approved', 'submitted'].includes(String(r.status)))
      .map((r) => ({
        id: r.id,
        from: String(r.data.from_date),
        to: String(r.data.to_date),
        label: `${employees.data?.find((e) => e.id === r.data.employee)?.name ?? r.owner_name ?? ''}${r.status === 'submitted' ? ' (pending)' : ''}`,
        tone: (r.status === 'approved'
          ? 'green'
          : 'amber') as CalendarEvent['tone'],
      })),
    ...(holidays.data?.items ?? []).map((h) => ({
      id: h.id,
      from: String(h.data.date),
      label: String(h.data.name),
      tone: 'red' as const,
    })),
  ]
  return (
    <Section
      title='Leave calendar'
      description='Approved leave, pending requests and public holidays. Click a day to request leave.'
    >
      <MonthCalendar
        events={events}
        onDayClick={canRequest ? setAdding : undefined}
      />
      {adding && (
        <RecordDialog
          kind='leave_request'
          defaults={{ from_date: adding, to_date: adding }}
          close={() => setAdding(null)}
        />
      )}
    </Section>
  )
}

function Balances() {
  const session = useSession()
  const employees = useEmployeeLookup()
  const [who, setWho] = useState('')
  return (
    <div className='space-y-4'>
      {(isHr(session.role) || session.role === 'department_manager') && (
        <div className='max-w-xs'>
          <Select
            label='Employee'
            value={who}
            onChange={setWho}
            placeholder='My balances'
            options={(employees.data ?? []).map((e) => ({
              value: e.id,
              label: e.name,
            }))}
          />
        </div>
      )}
      <BalanceCards key={who} employeeId={who || undefined} />
    </div>
  )
}

function AccrueButton() {
  const accrue = useAction<{ allocations: number }>(
    'accrue-leave',
    'Leave accrued from policies'
  )
  return (
    <Button
      size='sm'
      variant='outline'
      disabled={accrue.isPending}
      onClick={() => accrue.mutate({ year: new Date().getFullYear() })}
    >
      <CalendarPlus aria-hidden /> <T>Run accrual for</T>{' '}
      {new Date().getFullYear()}
    </Button>
  )
}

export function LeavePage() {
  const session = useSession()
  const year = new Date().getFullYear()
  const hrm = [
    'super_administrator',
    'company_administrator',
    'hr_manager',
  ].includes(session.role)
  return (
    <ModuleTabs
      title='Leave'
      description='Requests, balances, accruals, holidays and approvals.'
      tabs={[
        {
          id: 'balances',
          label: 'Balances',
          content: <Balances />,
          visible: !!session.employee_id || isHr(session.role),
        },
        { id: 'requests', label: 'Requests', kind: 'leave_request' },
        {
          id: 'calendar',
          label: 'Calendar',
          content: <LeaveCalendar />,
          visible: !!session.resources.leave_request?.read,
        },
        { id: 'types', label: 'Leave types', kind: 'leave_type' },
        {
          id: 'allocations',
          label: 'Allocations',
          kind: 'leave_allocation',
          table: { toolbar: hrm ? <AccrueButton /> : undefined },
        },
        {
          id: 'reports',
          label: 'Reports',
          content: (
            <ReportView
              name='absence'
              from={`${year}-01-01`}
              to={`${year}-12-31`}
            />
          ),
          visible: isHr(session.role) || session.role === 'department_manager',
        },
      ]}
    />
  )
}
