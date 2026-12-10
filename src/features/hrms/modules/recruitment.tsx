import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { BY_KIND } from '@shared/resources.mjs'
import { UserPlus } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { api, type RecordItem } from '../api'
import { tr } from '../i18n/translate'
import { humanize, today } from '../kit/format'
import {
  recordLabel,
  useAction,
  useRecords,
  useRefLabels,
  useTransition,
} from '../kit/hooks'
import { T } from '../kit/i18n'
import { ModuleTabs } from '../kit/module-tabs'
import { RecordDialog } from '../kit/record-form'
import { useCan } from '../kit/session'
import { TransitionDialog } from '../kit/transition-dialog'
import { EmptyState, ErrorState, StatCard } from '../kit/ui'
import { ReportView } from './reports'

const STAGES: string[] = BY_KIND.application.statuses

function HireDialog({
  application,
  close,
}: {
  application: RecordItem
  close: () => void
}) {
  const hire = useAction<{ employee_id: string }>(
    'hire',
    'Employee created and onboarding started'
  )
  const [email, setEmail] = useState('')
  const [date, setDate] = useState(today())
  return (
    <Dialog open onOpenChange={(o) => !o && close()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            <T>Hire candidate</T>
          </DialogTitle>
          <DialogDescription>
            <T>
              Creates the employee record, a personal-details record and the
              onboarding checklist in one step.
            </T>
          </DialogDescription>
        </DialogHeader>
        <form
          className='space-y-4'
          onSubmit={(e) => {
            e.preventDefault()
            hire.mutate(
              {
                application_id: application.id,
                work_email: email,
                hire_date: date,
              },
              { onSuccess: close }
            )
          }}
        >
          <div className='space-y-2'>
            <Label htmlFor='hire-email'>
              <T>Work email *</T>
            </Label>
            <Input
              id='hire-email'
              type='email'
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div className='space-y-2'>
            <Label htmlFor='hire-date'>
              <T>Start date *</T>
            </Label>
            <Input
              id='hire-date'
              type='date'
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>
          <div className='flex justify-end gap-2'>
            <Button type='button' variant='outline' onClick={close}>
              <T>Cancel</T>
            </Button>
            <Button disabled={hire.isPending}>
              {hire.isPending ? tr('Creating…') : tr('Hire')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** Drag-and-drop pipeline; every card also has keyboard-accessible stage buttons. */
function Pipeline() {
  const can = useCan('application')
  const apps = useRecords('application', { page_size: 500 })
  const candidates = useRefLabels('candidate')
  const openings = useRefLabels('job_opening')
  const run = useTransition('application')
  const [dragging, setDragging] = useState<string | null>(null)
  const [reject, setReject] = useState<RecordItem | null>(null)
  const [hiring, setHiring] = useState<RecordItem | null>(null)
  const [adding, setAdding] = useState(false)
  if (apps.isPending) return <Skeleton className='h-64 w-full' />
  if (apps.isError)
    return <ErrorState error={apps.error} retry={() => void apps.refetch()} />
  const items = apps.data.items

  function move(item: RecordItem, to: string) {
    if (item.status === to) return
    if (to === 'hired') {
      if (item.status !== 'offer')
        return void toast.error(tr('Move the candidate to Offer before hiring'))
      return setHiring(item)
    }
    if (to === 'rejected') return setReject(item)
    if (!item.actions.some((a) => a.to === to))
      return void toast.error(tr('That move is not allowed'))
    run.mutate({ id: item.id, to })
  }
  return (
    <div className='space-y-3'>
      <div className='flex justify-between gap-2'>
        <p className='text-sm text-muted-foreground'>
          <T>Drag cards between stages, or use the stage buttons.</T>
        </p>
        {can.create && (
          <Button size='sm' onClick={() => setAdding(true)}>
            <T>New application</T>
          </Button>
        )}
      </div>
      <div className='grid gap-3 overflow-x-auto md:grid-cols-3 xl:grid-cols-6'>
        {STAGES.map((stage) => {
          const column = items.filter((i) => i.status === stage)
          return (
            <section
              key={stage}
              aria-label={`${humanize(stage)} stage`}
              className='min-w-44 self-start rounded-lg bg-muted/40 p-2'
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                const item = items.find((i) => i.id === dragging)
                if (item) move(item, stage)
                setDragging(null)
              }}
            >
              <h3 className='mb-2 flex items-center justify-between px-1 text-sm font-medium'>
                {humanize(stage)}
                <Badge variant='secondary'>{column.length}</Badge>
              </h3>
              <div className='space-y-2'>
                {column.map((item) => (
                  <Card
                    key={item.id}
                    draggable={can.create}
                    onDragStart={() => setDragging(item.id)}
                    className='cursor-grab gap-0 py-0'
                  >
                    <CardContent className='space-y-2 p-3 text-sm'>
                      <p className='font-medium'>
                        {candidates.map.get(String(item.data.candidate)) ?? '…'}
                      </p>
                      <p className='text-xs text-muted-foreground'>
                        {openings.map.get(String(item.data.opening)) ?? '…'}
                      </p>
                      <div className='flex flex-wrap gap-1'>
                        {item.actions.map((a) => (
                          <Button
                            key={a.to}
                            size='sm'
                            variant='outline'
                            className='h-6 px-2 text-xs'
                            onClick={() => move(item, a.to)}
                          >
                            {a.label}
                          </Button>
                        ))}
                        {item.status === 'offer' && can.create && (
                          <Button
                            size='sm'
                            className='h-6 px-2 text-xs'
                            onClick={() => setHiring(item)}
                          >
                            <UserPlus aria-hidden /> <T>Hire</T>
                          </Button>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                ))}
                {column.length === 0 && (
                  <p className='px-1 py-4 text-center text-xs text-muted-foreground'>
                    <T>Empty</T>
                  </p>
                )}
              </div>
            </section>
          )
        })}
      </div>
      {reject && (
        <TransitionDialog
          kind='application'
          record={reject}
          action={{ to: 'rejected', label: 'Reject application', note: true }}
          close={() => setReject(null)}
        />
      )}
      {hiring && (
        <HireDialog application={hiring} close={() => setHiring(null)} />
      )}
      {adding && (
        <RecordDialog
          kind='application'
          defaults={{ applied_on: today() }}
          close={() => setAdding(false)}
        />
      )}
    </div>
  )
}

function Analytics() {
  const allowed = useQuery({
    queryKey: ['hrms', 'report-list'],
    queryFn: () => api<{ items: string[] }>('/reports'),
  })
  const openings = useRecords('job_opening', { page_size: 500 })
  const apps = useRecords('application', { page_size: 500 })
  const open =
    openings.data?.items.filter((o) => o.status === 'open').length ?? 0
  const hired = apps.data?.items.filter((a) => a.status === 'hired').length ?? 0
  return (
    <div className='space-y-4'>
      <div className='grid gap-4 sm:grid-cols-3'>
        <StatCard
          label='Open positions'
          value={open}
          loading={openings.isPending}
        />
        <StatCard
          label='Applications'
          value={apps.data?.total ?? 0}
          loading={apps.isPending}
        />
        <StatCard
          label='Hires'
          value={hired}
          loading={apps.isPending}
          hint={
            apps.data?.total
              ? `${Math.round((hired / apps.data.total) * 100)}% conversion`
              : undefined
          }
        />
      </div>
      {allowed.data?.items.includes('recruitment') && (
        <ReportView name='recruitment' />
      )}
    </div>
  )
}

export function RecruitmentPage() {
  return (
    <ModuleTabs
      title='Recruitment'
      description='Openings, candidates, pipeline, interviews and hiring decisions.'
      tabs={[
        { id: 'openings', label: 'Job openings', kind: 'job_opening' },
        {
          id: 'pipeline',
          label: 'Pipeline',
          content: <Pipeline />,
          visible: true,
        },
        { id: 'candidates', label: 'Candidates', kind: 'candidate' },
        { id: 'applications', label: 'Applications', kind: 'application' },
        { id: 'interviews', label: 'Interviews', kind: 'interview' },
        { id: 'messages', label: 'Communication', kind: 'candidate_message' },
        {
          id: 'analytics',
          label: 'Analytics',
          content: <Analytics />,
          visible: true,
        },
      ]}
    />
  )
}
void recordLabel
void EmptyState
