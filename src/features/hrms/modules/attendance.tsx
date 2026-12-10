import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Clock, Coffee, LogIn, LogOut, MapPin } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { api } from '../api'
import { tr } from '../i18n/translate'
import { MonthCalendar, type CalendarEvent } from '../kit/calendar'
import { formatDateTime } from '../kit/format'
import { useAction, useEmployeeLookup, useRecords } from '../kit/hooks'
import { T } from '../kit/i18n'
import { ModuleTabs } from '../kit/module-tabs'
import { RecordDialog } from '../kit/record-form'
import { ResourceTable } from '../kit/resource-table'
import { useCan, useSession } from '../kit/session'
import { EmptyState, Section } from '../kit/ui'
import { ReportView } from './reports'

type ClockState = {
  linked: boolean
  open: null | {
    id: string
    clock_in: string
    break_started_at: string | null
    break_minutes: number
  }
}

function useElapsed(since?: string) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!since) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [since])
  if (!since) return ''
  const s = Math.max(0, Math.floor((now - Date.parse(since)) / 1000))
  return `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

export function ClockWidget() {
  const state = useQuery({
    queryKey: ['hrms', 'clock'],
    queryFn: () => api<ClockState>('/clock'),
    refetchInterval: 60_000,
  })
  const clock = useAction('clock')
  const [share, setShare] = useState(false)
  const elapsed = useElapsed(state.data?.open?.clock_in)
  if (!state.data?.linked) return null
  const open = state.data.open
  async function press(action: 'in' | 'out' | 'break_start' | 'break_end') {
    let location: string | undefined
    if (action === 'in' && share && navigator.geolocation) {
      location = await new Promise<string | undefined>((resolve) =>
        navigator.geolocation.getCurrentPosition(
          (p) =>
            resolve(
              `${p.coords.latitude.toFixed(3)},${p.coords.longitude.toFixed(3)}`
            ),
          () => resolve(undefined),
          { timeout: 5000 }
        )
      )
    }
    clock.mutate(
      { action, location },
      { onSuccess: () => void state.refetch() }
    )
  }
  return (
    <Section
      title='Time clock'
      description={
        open
          ? `Clocked in at ${formatDateTime(open.clock_in)}`
          : tr('You are not clocked in')
      }
    >
      <div className='flex flex-wrap items-center gap-4'>
        <div
          className='flex items-center gap-2 font-mono text-3xl tabular-nums'
          aria-live='off'
        >
          <Clock className='size-6 text-muted-foreground' aria-hidden />
          {open ? elapsed : '--:--:--'}
        </div>
        {!open && (
          <Button disabled={clock.isPending} onClick={() => void press('in')}>
            <LogIn aria-hidden /> <T>Clock in</T>
          </Button>
        )}
        {open && (
          <>
            <Button
              variant='destructive'
              disabled={clock.isPending || !!open.break_started_at}
              onClick={() => void press('out')}
            >
              <LogOut aria-hidden /> <T>Clock out</T>
            </Button>
            <Button
              variant='outline'
              disabled={clock.isPending}
              onClick={() =>
                void press(open.break_started_at ? 'break_end' : 'break_start')
              }
            >
              <Coffee aria-hidden />{' '}
              {open.break_started_at ? tr('End break') : tr('Start break')}
            </Button>
            <span className='text-sm text-muted-foreground'>
              <T>Breaks today:</T> {open.break_minutes} <T>min</T>
            </span>
          </>
        )}
        {!open && (
          <div className='flex items-center gap-2'>
            <Checkbox
              id='share-location'
              checked={share}
              onCheckedChange={(v) => setShare(v === true)}
            />
            <Label htmlFor='share-location' className='font-normal'>
              <MapPin className='me-1 inline size-3' aria-hidden />
              <T>Attach my approximate location (optional)</T>
            </Label>
          </div>
        )}
      </div>
      <p className='mt-3 text-xs text-muted-foreground'>
        <T>
          Location is only recorded when you opt in, is visible to HR only, and
          is never tracked continuously.
        </T>
      </p>
    </Section>
  )
}

function MyAttendance() {
  const session = useSession()
  const entries = useRecords(
    'attendance_entry',
    { page_size: 500, owner: session.employee_id ?? undefined },
    !!session.employee_id
  )
  const [adding, setAdding] = useState(false)
  const events: CalendarEvent[] = useMemo(
    () =>
      (entries.data?.items ?? []).map((e) => {
        const inT = Date.parse(String(e.data.clock_in))
        const out = e.data.clock_out
          ? Date.parse(String(e.data.clock_out))
          : NaN
        const hours = Number.isNaN(out)
          ? null
          : (out - inT) / 3600000 - Number(e.data.break_minutes ?? 0) / 60
        return {
          id: e.id,
          from: String(e.data.work_date),
          label: hours === null ? 'In progress' : `${hours.toFixed(1)} h`,
          tone:
            e.status === 'approved'
              ? 'green'
              : e.status === 'rejected'
                ? 'red'
                : 'amber',
        }
      }),
    [entries.data]
  )
  if (!session.employee_id)
    return (
      <EmptyState
        icon={Clock}
        title='Your account is not linked to an employee record.'
        description='Ask HR to link your account to an employee record to clock in and track your time.'
      />
    )
  return (
    <div className='space-y-4'>
      <ClockWidget />
      <Section
        title='My attendance calendar'
        actions={
          <Button size='sm' variant='outline' onClick={() => setAdding(true)}>
            <T>Manual entry</T>
          </Button>
        }
      >
        <MonthCalendar events={events} />
      </Section>
      <ResourceTable
        kind='attendance_entry'
        ownerId={session.employee_id}
        title='My entries'
      />
      {adding && (
        <RecordDialog
          kind='attendance_entry'
          defaults={{ source: 'manual' }}
          close={() => setAdding(false)}
        />
      )}
    </div>
  )
}

function Roster() {
  const shifts = useRecords('shift', { page_size: 100 })
  const assignments = useRecords('shift_assignment', { page_size: 500 })
  const employees = useEmployeeLookup()
  const can = useCan('shift_assignment')
  const [adding, setAdding] = useState<string | null>(null)
  const colour = new Map(
    (shifts.data?.items ?? []).map((s) => [
      s.id,
      String(s.data.color ?? 'blue'),
    ])
  )
  const name = new Map(
    (shifts.data?.items ?? []).map((s) => [s.id, String(s.data.name)])
  )
  const events: CalendarEvent[] = (assignments.data?.items ?? []).map((a) => ({
    id: a.id,
    from: String(a.data.work_date),
    label: `${employees.data?.find((e) => e.id === a.data.employee)?.name.split(' ')[0] ?? '…'} · ${name.get(String(a.data.shift)) ?? ''}`,
    tone: (colour.get(String(a.data.shift)) as CalendarEvent['tone']) ?? 'blue',
  }))
  return (
    <div className='space-y-4'>
      <Section
        title='Shift roster'
        description={
          can.create
            ? tr(
                'Click a day to assign a shift. Rotating patterns: assign the same employee to different shifts across weeks.'
              )
            : tr('Your assigned shifts.')
        }
      >
        <MonthCalendar
          events={events}
          onDayClick={can.create ? setAdding : undefined}
        />
      </Section>
      {adding && (
        <RecordDialog
          kind='shift_assignment'
          defaults={{ work_date: adding }}
          close={() => setAdding(null)}
        />
      )}
      <ResourceTable kind='shift_assignment' title='Assignments' />
    </div>
  )
}

function Holidays() {
  const holidays = useRecords('holiday', { page_size: 500 })
  const events: CalendarEvent[] = (holidays.data?.items ?? []).map((h) => ({
    id: h.id,
    from: String(h.data.date),
    label: String(h.data.name),
    tone: h.data.optional ? 'gray' : 'red',
  }))
  return (
    <div className='space-y-4'>
      <Section title='Holiday calendar'>
        <MonthCalendar events={events} />
      </Section>
      <ResourceTable kind='holiday' />
    </div>
  )
}

export function AttendancePage() {
  const year = new Date().getFullYear()
  return (
    <ModuleTabs
      title='Attendance & time'
      description='Clock in and out, timesheets, shifts, schedules and holidays.'
      tabs={[
        {
          id: 'me',
          label: 'My time',
          content: <MyAttendance />,
          visible: true,
        },
        {
          id: 'entries',
          label: 'Entries & approvals',
          kind: 'attendance_entry',
        },
        {
          id: 'corrections',
          label: 'Corrections',
          kind: 'attendance_correction',
        },
        { id: 'timesheets', label: 'Timesheets', kind: 'timesheet' },
        {
          id: 'shifts',
          label: 'Shifts & roster',
          content: (
            <>
              <Roster />
              <div className='mt-6'>
                <ResourceTable kind='shift' title='Shift definitions' />
              </div>
            </>
          ),
          visible: true,
        },
        { id: 'schedules', label: 'Work schedules', kind: 'work_schedule' },
        {
          id: 'holidays',
          label: 'Holidays',
          content: <Holidays />,
          visible: true,
        },
        {
          id: 'reports',
          label: 'Reports',
          content: (
            <ReportView
              name='attendance'
              from={`${year}-01-01`}
              to={`${year}-12-31`}
            />
          ),
          visible: true,
        },
      ]}
    />
  )
}
