import { useState } from 'react'
import { useQueries } from '@tanstack/react-query'
import { BY_KIND } from '@shared/resources.mjs'
import { CheckCircle2, History, XCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Main } from '@/components/layout/main'
import {
  api,
  type RecordAction,
  type RecordItem,
  type RecordPage,
} from '../api'
import { tr } from '../i18n/translate'
import { displayValue, formatDate } from '../kit/format'
import { listQuery, useTransition } from '../kit/hooks'
import { T } from '../kit/i18n'
import { useSession } from '../kit/session'
import { HistorySheet } from '../kit/timeline'
import { TransitionDialog } from '../kit/transition-dialog'
import { EmptyState, PageHeader, StatusBadge } from '../kit/ui'

const KINDS = [
  'leave_request',
  'attendance_entry',
  'attendance_correction',
  'timesheet',
  'expense_claim',
  'mileage_claim',
  'resignation',
  'enrolment',
  'hr_request',
  'payroll_period',
  'review',
]

function summary(kind: string, item: RecordItem, currency: string) {
  const resource = BY_KIND[kind]
  return resource.fields
    .filter(
      (f) =>
        f.list &&
        f.type !== 'employee' &&
        item.data[f.key] !== undefined &&
        !f.type.startsWith('ref:')
    )
    .slice(0, 4)
    .map((f) => `${f.label}: ${displayValue(f, item, currency)}`)
    .join(' · ')
}

/** Everything awaiting the signed-in user's decision, across modules. */
export function ApprovalsInbox({ embedded }: { embedded?: boolean }) {
  const session = useSession()
  const run = useTransition('x')
  const [pending, setPending] = useState<{
    kind: string
    item: RecordItem
    action: RecordAction
  } | null>(null)
  const [history, setHistory] = useState<RecordItem | null>(null)
  const visible = KINDS.filter((k) => session.resources[k]?.read)
  const results = useQueries({
    queries: visible.map((kind) => ({
      queryKey: ['hrms', 'records', kind, { inbox: true }],
      queryFn: () =>
        api<RecordPage>(
          `/records/${kind}?${listQuery({ page_size: 100, sort: 'created_at', dir: 'asc' })}`
        ),
    })),
  })
  const rows = results.flatMap((r, i) =>
    (r.data?.items ?? [])
      .filter((it) =>
        it.actions.some((a) =>
          ['approved', 'rejected', 'completed'].includes(a.to)
        )
      )
      .map((it) => ({ kind: visible[i], item: it }))
  )
  const loading = results.some((r) => r.isPending)
  void run
  const content = (
    <>
      {loading && <Skeleton className='h-32 w-full' />}
      {!loading && rows.length === 0 && (
        <EmptyState
          title='Nothing waiting for you'
          description='Requests that need your approval will appear here.'
        />
      )}
      <ul className='space-y-2'>
        {rows.map(({ kind, item }) => (
          <li
            key={item.id}
            className='flex flex-wrap items-center gap-3 rounded-md border bg-card p-3 text-sm'
          >
            <div className='min-w-0 flex-1'>
              <p className='font-medium'>
                {BY_KIND[kind].label} · {item.owner_name ?? tr('Company')}
              </p>
              <p className='truncate text-muted-foreground'>
                {summary(kind, item, session.currency)}
              </p>
              <p className='text-xs text-muted-foreground'>
                <T>Submitted</T> {formatDate(item.updated_at)}{' '}
                <StatusBadge status={item.status} />
              </p>
            </div>
            <Button
              size='sm'
              variant='ghost'
              aria-label={tr('History')}
              onClick={() => setHistory(item)}
            >
              <History aria-hidden />
            </Button>
            {item.actions
              .filter((a) =>
                ['approved', 'completed', 'rejected'].includes(a.to)
              )
              .map((a) => (
                <Button
                  key={a.to}
                  size='sm'
                  variant={a.to === 'rejected' ? 'outline' : 'default'}
                  onClick={() => setPending({ kind, item, action: a })}
                >
                  {a.to === 'rejected' ? (
                    <XCircle aria-hidden />
                  ) : (
                    <CheckCircle2 aria-hidden />
                  )}{' '}
                  {a.label}
                </Button>
              ))}
          </li>
        ))}
      </ul>
      {pending && (
        <TransitionDialog
          kind={pending.kind}
          record={pending.item}
          action={pending.action}
          close={() => setPending(null)}
        />
      )}
      <HistorySheet record={history} onClose={() => setHistory(null)} />
    </>
  )
  if (embedded) return <div className='space-y-3'>{content}</div>
  return (
    <Main id='content' className='space-y-5'>
      <PageHeader
        title='Approvals'
        description='Leave, attendance, timesheets, expenses, requests and payroll awaiting your decision.'
      />
      {content}
    </Main>
  )
}
