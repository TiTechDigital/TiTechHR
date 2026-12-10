import { type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import {
  ArrowDown,
  ArrowUp,
  Cake,
  CalendarCheck,
  FileClock,
  PartyPopper,
  Settings2,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { Main } from '@/components/layout/main'
import { api, type Session } from './api'
import { tr } from './i18n/translate'
import { BarSeries, Donut, LineSeries } from './kit/charts'
import { formatMoney, humanize } from './kit/format'
import { type Preferences, preferencesKey, usePreferences, T } from './kit/i18n'
import {
  EmptyState,
  ErrorState,
  PageHeader,
  Progress,
  Section,
  StatCard,
} from './kit/ui'

type Counts = {
  total: number
  active: number
  inactive: number
  new_hires: number
  expiring_contracts?: number
}
type Insights = {
  birthdays?: { id: string; name: string; in_days: number }[]
  anniversaries?: { id: string; name: string; in_days: number; years: number }[]
  attendance?: { present_today: number; on_leave_today: number }
  absence?: { month: string; days: number }[]
  departments?: { name: string; value: number }[]
  by_status?: { status: string; value: number }[]
  turnover?: { leavers: number; headcount: number; rate: number }
  payroll?: {
    id: string
    name: string
    status: string
    totals: { gross: number; net: number; entries: number } | null
  }[]
  leave_balances?: {
    id: string
    name: string
    allocated: number
    taken: number
    available: number
  }[]
  pending_approvals: { kind: string; label: string; count: number }[]
  unread: number
}

const WIDGETS = [
  { id: 'counts', label: 'Workforce counts' },
  { id: 'approvals', label: 'Pending approvals' },
  { id: 'attendance', label: 'Attendance today' },
  { id: 'balances', label: 'My leave balances' },
  { id: 'birthdays', label: 'Birthdays' },
  { id: 'anniversaries', label: 'Work anniversaries' },
  { id: 'departments', label: 'Department statistics' },
  { id: 'status', label: 'Employees by status' },
  { id: 'turnover', label: 'Employee turnover' },
  { id: 'absence', label: 'Absence trend' },
  { id: 'payroll', label: 'Payroll summary' },
]
type Layout = { order: string[]; hidden: string[] }
/** Merge the saved layout with the current widget list (new widgets appear at the end). */
function normalizeLayout(saved?: Layout): Layout {
  const ids = WIDGETS.map((w) => w.id)
  if (!saved) return { order: ids, hidden: [] }
  const known = new Set(ids)
  return {
    order: [
      ...saved.order.filter((id) => known.has(id)),
      ...ids.filter((id) => !saved.order.includes(id)),
    ],
    hidden: saved.hidden.filter((id) => known.has(id)),
  }
}

function Customize({
  layout,
  setLayout,
}: {
  layout: Layout
  setLayout: (l: Layout) => void
}) {
  const move = (id: string, delta: number) => {
    const order = [...layout.order]
    const i = order.indexOf(id)
    const j = i + delta
    if (j < 0 || j >= order.length) return
    ;[order[i], order[j]] = [order[j], order[i]]
    setLayout({ ...layout, order })
  }
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant='outline' size='sm'>
          <Settings2 aria-hidden /> <T>Customize</T>
        </Button>
      </SheetTrigger>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>
            <T>Dashboard widgets</T>
          </SheetTitle>
          <SheetDescription>
            <T>Show, hide and reorder widgets. Saved to your account.</T>
          </SheetDescription>
        </SheetHeader>
        <ul className='space-y-2 p-4'>
          {layout.order.map((id) => {
            const w = WIDGETS.find((x) => x.id === id)!
            const hidden = layout.hidden.includes(id)
            return (
              <li key={id} className='flex items-center gap-2 text-sm'>
                <Switch
                  checked={!hidden}
                  aria-label={`Show ${w.label}`}
                  onCheckedChange={(v) =>
                    setLayout({
                      ...layout,
                      hidden: v
                        ? layout.hidden.filter((h) => h !== id)
                        : [...layout.hidden, id],
                    })
                  }
                />
                <span className='flex-1'>{w.label}</span>
                <Button
                  variant='ghost'
                  size='icon'
                  className='size-7'
                  aria-label={`Move ${w.label} up`}
                  onClick={() => move(id, -1)}
                >
                  <ArrowUp aria-hidden />
                </Button>
                <Button
                  variant='ghost'
                  size='icon'
                  className='size-7'
                  aria-label={`Move ${w.label} down`}
                  onClick={() => move(id, 1)}
                >
                  <ArrowDown aria-hidden />
                </Button>
              </li>
            )
          })}
        </ul>
        <div className='p-4'>
          <Button
            variant='outline'
            size='sm'
            onClick={() =>
              setLayout({ order: WIDGETS.map((w) => w.id), hidden: [] })
            }
          >
            <T>Reset to default</T>
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  )
}

const counters = [
  { key: 'total', label: 'Total employees', icon: Users },
  { key: 'active', label: 'Active employees', icon: UserCheck },
  { key: 'inactive', label: 'Inactive employees', icon: UserMinus },
  { key: 'new_hires', label: 'Hired in the last 30 days', icon: UserPlus },
  {
    key: 'expiring_contracts',
    label: 'Contracts ending within 30 days',
    icon: FileClock,
  },
] as const

function dayLabel(n: number) {
  return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : `In ${n} days`
}

export function HrDashboard({ session }: { session: Session }) {
  const queryClient = useQueryClient()
  const { prefs } = usePreferences()
  const layout = normalizeLayout(prefs.dashboard)
  // The layout is stored with the user's preferences on the server.
  const setLayoutState = (next: Layout) => {
    queryClient.setQueryData<Preferences>(preferencesKey, {
      ...prefs,
      dashboard: next,
    })
    api('/preferences', 'PUT', { dashboard: next }).catch(() =>
      toast.error(tr('Could not save the dashboard layout.'))
    )
  }
  const counts = useQuery({
    queryKey: ['hrms', 'dashboard'],
    queryFn: () => api<Counts>('/dashboard'),
    enabled: session.access.employee_write,
  })
  const insights = useQuery({
    queryKey: ['hrms', 'insights'],
    queryFn: () => api<Insights>('/insights'),
  })
  const data = insights.data

  const widgets: Record<string, () => ReactNode> = {
    counts: () =>
      session.access.employee_write ? (
        <div className='grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-5'>
          {counters.map(({ key, label, icon }) => (
            <StatCard
              key={key}
              label={label}
              icon={icon}
              value={(counts.data?.[key] ?? 0).toLocaleString()}
              loading={counts.isPending}
            />
          ))}
        </div>
      ) : null,
    approvals: () => (
      <Section
        title='Pending approvals'
        actions={
          <Button asChild size='sm' variant='outline'>
            <Link to='/approvals'>
              <T>Open inbox</T>
            </Link>
          </Button>
        }
      >
        {!data ? (
          <Skeleton className='h-16' />
        ) : data.pending_approvals.length === 0 ? (
          <p className='text-sm text-muted-foreground'>
            <T>Nothing is waiting for your decision.</T>
          </p>
        ) : (
          <ul className='space-y-1 text-sm'>
            {data.pending_approvals.map((p) => (
              <li key={p.kind} className='flex justify-between'>
                <span>{p.label}</span>
                <span className='font-semibold tabular-nums'>{p.count}</span>
              </li>
            ))}
          </ul>
        )}
      </Section>
    ),
    attendance: () =>
      data?.attendance ? (
        <div className='grid gap-4 sm:grid-cols-2'>
          <StatCard
            label='Clocked in today'
            value={data.attendance.present_today}
            icon={CalendarCheck}
          />
          <StatCard
            label='On approved leave today'
            value={data.attendance.on_leave_today}
            icon={UserMinus}
          />
        </div>
      ) : null,
    balances: () =>
      data?.leave_balances?.some((b) => b.allocated > 0) ? (
        <Section title='My leave balances'>
          <ul className='space-y-3'>
            {data.leave_balances
              .filter((b) => b.allocated > 0)
              .map((b) => (
                <li key={b.id} className='text-sm'>
                  <div className='mb-1 flex justify-between'>
                    <span>{b.name}</span>
                    <span className='tabular-nums'>
                      {b.available} / {b.allocated} <T>days</T>
                    </span>
                  </div>
                  <Progress
                    value={(b.taken / b.allocated) * 100}
                    aria-label={`${b.name} used`}
                    className='h-1.5'
                  />
                </li>
              ))}
          </ul>
        </Section>
      ) : null,
    birthdays: () =>
      data?.birthdays ? (
        <Section title='Upcoming birthdays'>
          {data.birthdays.length === 0 ? (
            <p className='text-sm text-muted-foreground'>
              <T>None in the next 30 days.</T>
            </p>
          ) : (
            <ul className='space-y-1 text-sm'>
              {data.birthdays.map((b) => (
                <li key={b.id} className='flex items-center gap-2'>
                  <Cake className='size-4 text-muted-foreground' aria-hidden />
                  {b.name}
                  <span className='ms-auto text-muted-foreground'>
                    {dayLabel(b.in_days)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Section>
      ) : null,
    anniversaries: () =>
      data?.anniversaries ? (
        <Section title='Work anniversaries'>
          {data.anniversaries.length === 0 ? (
            <p className='text-sm text-muted-foreground'>
              <T>None in the next 30 days.</T>
            </p>
          ) : (
            <ul className='space-y-1 text-sm'>
              {data.anniversaries.map((b) => (
                <li key={b.id} className='flex items-center gap-2'>
                  <PartyPopper
                    className='size-4 text-muted-foreground'
                    aria-hidden
                  />
                  {b.name} · {b.years} {b.years === 1 ? 'year' : 'years'}
                  <span className='ms-auto text-muted-foreground'>
                    {dayLabel(b.in_days)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Section>
      ) : null,
    departments: () =>
      data?.departments ? (
        <Section title='Headcount by department'>
          {data.departments.length ? (
            <BarSeries data={data.departments} x='name' series={['value']} />
          ) : (
            <EmptyState title='No employees yet' />
          )}
        </Section>
      ) : null,
    status: () =>
      data?.by_status ? (
        <Section title='Employees by status'>
          {data.by_status.length ? (
            <Donut
              data={data.by_status.map((s) => ({
                name: humanize(s.status),
                value: s.value,
              }))}
            />
          ) : (
            <EmptyState title='No employees yet' />
          )}
        </Section>
      ) : null,
    turnover: () =>
      data?.turnover ? (
        <StatCard
          label='Turnover, last 12 months'
          value={`${data.turnover.rate}%`}
          hint={`${data.turnover.leavers} leavers · ${data.turnover.headcount} current headcount`}
        />
      ) : null,
    absence: () =>
      data?.absence ? (
        <Section title='Absence (approved leave days)'>
          {data.absence.length ? (
            <LineSeries data={data.absence} x='month' series={['days']} />
          ) : (
            <p className='text-sm text-muted-foreground'>
              <T>No approved leave in the last six months.</T>
            </p>
          )}
        </Section>
      ) : null,
    payroll: () =>
      data?.payroll ? (
        <Section
          title='Payroll summary'
          actions={
            <Button asChild size='sm' variant='outline'>
              <Link to='/payroll'>
                <T>Payroll</T>
              </Link>
            </Button>
          }
        >
          {data.payroll.length === 0 ? (
            <p className='text-sm text-muted-foreground'>
              <T>No payroll periods yet.</T>
            </p>
          ) : (
            <ul className='space-y-1 text-sm'>
              {data.payroll.map((p) => (
                <li key={p.id} className='flex justify-between gap-2'>
                  <span>
                    {p.name} · {humanize(p.status)}
                  </span>
                  <span className='tabular-nums'>
                    {p.totals
                      ? `${formatMoney(p.totals.net, session.currency)} net · ${p.totals.entries}`
                      : '—'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Section>
      ) : null,
  }
  const wide = new Set(['counts', 'attendance'])
  const rendered = layout.order
    .filter((id) => !layout.hidden.includes(id))
    .map((id) => ({ id, node: widgets[id]() }))
    .filter((w) => w.node)
  return (
    <Main id='content' className='space-y-6'>
      <PageHeader
        title='Dashboard'
        description={`${session.company_name} · ${session.country} · ${session.currency}`}
        actions={<Customize layout={layout} setLayout={setLayoutState} />}
      />
      {insights.isError && (
        <ErrorState
          error={insights.error}
          retry={() => void insights.refetch()}
        />
      )}
      {insights.isPending ? (
        <Skeleton className='h-64 w-full' />
      ) : rendered.length === 0 ? (
        <EmptyState
          title='No widgets to show'
          description='Use Customize to turn widgets on, or ask HR for access to more data.'
        />
      ) : (
        <div className='grid gap-4 lg:grid-cols-2'>
          {rendered.map(({ id, node }) => (
            <div
              key={id}
              className={wide.has(id) ? 'lg:col-span-2' : undefined}
            >
              {node}
            </div>
          ))}
        </div>
      )}
    </Main>
  )
}
