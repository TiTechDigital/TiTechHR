import { useState } from 'react'
import { ClipboardList, LogOut } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { formatDate } from '../kit/format'
import {
  useAction,
  useEmployeeLookup,
  useRecords,
  useTransition,
} from '../kit/hooks'
import { ModuleTabs } from '../kit/module-tabs'
import { ResourceTable } from '../kit/resource-table'
import { useCan } from '../kit/session'
import {
  EmptyState,
  ErrorState,
  Progress,
  Section,
  Select,
  StatusBadge,
} from '../kit/ui'

function StartProcess({
  process,
  close,
}: {
  process: 'onboarding' | 'offboarding'
  close: () => void
}) {
  const employees = useEmployeeLookup()
  const start = useAction<{ created: number }>(
    'start-process',
    `${process === 'onboarding' ? 'Onboarding' : 'Offboarding'} checklist created`
  )
  const [employee, setEmployee] = useState('')
  return (
    <Dialog open onOpenChange={(o) => !o && close()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Start {process}</DialogTitle>
          <DialogDescription>
            Creates the standard checklist (documents, equipment, accounts,
            probation or asset return, exit interview) with due dates.
          </DialogDescription>
        </DialogHeader>
        <div className='space-y-2'>
          <Label htmlFor='start-employee'>Employee</Label>
          <Select
            id='start-employee'
            label='Employee'
            value={employee}
            onChange={setEmployee}
            placeholder='Select employee…'
            options={(employees.data ?? []).map((e) => ({
              value: e.id,
              label: e.name,
            }))}
          />
        </div>
        <div className='flex justify-end gap-2'>
          <Button variant='outline' onClick={close}>
            Cancel
          </Button>
          <Button
            disabled={!employee || start.isPending}
            onClick={() =>
              start.mutate(
                { employee_id: employee, process },
                { onSuccess: close }
              )
            }
          >
            Start {process}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function Checklists({ process }: { process: 'onboarding' | 'offboarding' }) {
  const can = useCan('checklist_task')
  const canWrite = can.write
  const tasks = useRecords('checklist_task', {
    page_size: 500,
    filters: { process },
  })
  const employees = useEmployeeLookup()
  const run = useTransition('checklist_task')
  const [starting, setStarting] = useState(false)
  if (tasks.isPending) return <Skeleton className='h-40 w-full' />
  if (tasks.isError)
    return <ErrorState error={tasks.error} retry={() => void tasks.refetch()} />
  const groups = new Map<string, typeof tasks.data.items>()
  for (const t of tasks.data.items)
    groups.set(String(t.owner_employee_id), [
      ...(groups.get(String(t.owner_employee_id)) ?? []),
      t,
    ])
  return (
    <div className='space-y-4'>
      {can.create && (
        <div className='flex justify-end'>
          <Button size='sm' onClick={() => setStarting(true)}>
            {process === 'onboarding' ? (
              <ClipboardList aria-hidden />
            ) : (
              <LogOut aria-hidden />
            )}{' '}
            Start {process}
          </Button>
        </div>
      )}
      {groups.size === 0 && (
        <EmptyState
          title={`No ${process} checklists`}
          description={
            can.create
              ? `Start ${process} for an employee to generate tasks.`
              : 'Nothing has been assigned to you.'
          }
        />
      )}
      {[...groups.entries()].map(([employeeId, list]) => {
        const done = list.filter((t) => t.status === 'done').length
        const name =
          employees.data?.find((e) => e.id === employeeId)?.name ??
          list[0]?.owner_name ??
          'Employee'
        return (
          <Section
            key={employeeId}
            title={name}
            description={`${done} of ${list.length} tasks complete`}
          >
            <Progress
              value={(done / list.length) * 100}
              aria-label={`${name} progress`}
              className='mb-3 h-2'
            />
            <ul className='divide-y'>
              {list.map((t) => (
                <li
                  key={t.id}
                  className='flex flex-wrap items-center gap-3 py-2 text-sm'
                >
                  <StatusBadge status={t.status} />
                  <span className='min-w-0 flex-1'>
                    <span className='font-medium'>{String(t.data.title)}</span>{' '}
                    <span className='text-muted-foreground'>
                      · {String(t.data.category).replaceAll('_', ' ')} · due{' '}
                      {formatDate(t.data.due_on)}
                    </span>
                  </span>
                  {canWrite &&
                    t.actions
                      .filter((a) => a.to === 'done' || a.to === 'in_progress')
                      .map((a) => (
                        <Button
                          key={a.to}
                          size='sm'
                          variant={a.to === 'done' ? 'default' : 'outline'}
                          disabled={run.isPending}
                          onClick={() => run.mutate({ id: t.id, to: a.to })}
                        >
                          {a.label}
                        </Button>
                      ))}
                </li>
              ))}
            </ul>
          </Section>
        )
      })}
      {starting && (
        <StartProcess process={process} close={() => setStarting(false)} />
      )}
    </div>
  )
}

export function LifecyclePage() {
  return (
    <ModuleTabs
      title='Onboarding & offboarding'
      description='Checklists, probation, resignations, terminations and exit interviews.'
      tabs={[
        {
          id: 'onboarding',
          label: 'Onboarding',
          content: <Checklists process='onboarding' />,
          visible: true,
        },
        {
          id: 'offboarding',
          label: 'Offboarding',
          content: <Checklists process='offboarding' />,
          visible: true,
        },
        {
          id: 'tasks',
          label: 'All tasks',
          content: <ResourceTable kind='checklist_task' />,
          visible: true,
        },
        { id: 'resignations', label: 'Resignations', kind: 'resignation' },
        { id: 'terminations', label: 'Terminations', kind: 'termination' },
        { id: 'exit', label: 'Exit interviews', kind: 'exit_interview' },
      ]}
    />
  )
}
