import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ArrowLeft, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Main } from '@/components/layout/main'
import { api, type Employee, type Session } from './api'
import { tr } from './i18n/translate'
import { formatDate } from './kit/format'
import { useEmployeeLookup } from './kit/hooks'
import { T } from './kit/i18n'
import { ResourceTable } from './kit/resource-table'
import { StatusBadge } from './kit/ui'
import { DocumentList } from './modules/documents'
import { BalanceCards } from './modules/leave'
import { ContactsAndBank, PersonalDetails } from './modules/personal'

type Contract = {
  id: string
  reference: string
  kind: 'permanent' | 'fixed_term' | 'internship'
  starts_on: string
  ends_on: string | null
  terminated_on?: string | null
  termination_reason?: string | null
}
const kinds = {
  permanent: 'Permanent',
  fixed_term: 'Fixed term',
  internship: 'Internship',
}
type Dialog =
  | { mode: 'add' }
  | { mode: 'renew' | 'amend' | 'terminate'; contract: Contract }

const nextDay = (iso: string | null) => {
  if (!iso) return ''
  const d = new Date(`${iso}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().slice(0, 10)
}

const TITLES = {
  add: 'Add employment contract',
  renew: 'Renew contract',
  amend: 'Amend contract',
  terminate: 'Terminate contract',
}

function Contracts({
  employeeId,
  editable,
}: {
  employeeId: string
  editable: boolean
}) {
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const queryClient = useQueryClient()
  const path = `/employees/${employeeId}/contracts`
  const key = ['hrms', 'contracts', employeeId]
  const contracts = useQuery({
    queryKey: key,
    queryFn: () => api<Contract[]>(`/employees/${employeeId}/contracts`),
  })
  const save = useMutation({
    mutationFn: ({
      method,
      url,
      body,
    }: {
      method: string
      url: string
      body: unknown
    }) => api(url, method, body),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: key }),
        queryClient.invalidateQueries({ queryKey: ['hrms', 'dashboard'] }),
      ])
      setDialog(null)
    },
  })
  const open = (next: Dialog) => {
    save.reset()
    setDialog(next)
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!dialog) return
    const form = new FormData(event.currentTarget)
    const text = (name: string) => String(form.get(name) ?? '')
    if (dialog.mode === 'add' || dialog.mode === 'renew') {
      save.mutate({
        method: 'POST',
        url: path,
        body: {
          reference: text('reference'),
          kind: text('kind'),
          starts_on: text('starts_on'),
          ends_on: text('ends_on') || null,
        },
      })
    } else if (dialog.mode === 'amend') {
      save.mutate({
        method: 'PATCH',
        url: `${path}/${dialog.contract.id}`,
        body: {
          action: 'amend',
          reference: text('reference'),
          kind: text('kind'),
          ends_on: text('ends_on') || null,
        },
      })
    } else {
      save.mutate({
        method: 'PATCH',
        url: `${path}/${dialog.contract.id}`,
        body: {
          action: 'terminate',
          terminated_on: text('terminated_on'),
          reason: text('reason'),
        },
      })
    }
  }
  const current = dialog && 'contract' in dialog ? dialog.contract : undefined
  return (
    <Card>
      <CardHeader className='flex flex-row items-center justify-between gap-3'>
        <CardTitle>
          <T>Contract history</T>
        </CardTitle>
        {editable && (
          <Button variant='outline' onClick={() => open({ mode: 'add' })}>
            <Plus aria-hidden /> <T>Add contract</T>
          </Button>
        )}
      </CardHeader>
      <CardContent>
        {contracts.isPending && <Skeleton className='h-16 w-full' />}
        {contracts.isError && (
          <p role='alert' className='text-sm text-destructive'>
            {contracts.error.message}
          </p>
        )}
        {contracts.data?.length === 0 && (
          <p className='text-sm text-muted-foreground'>
            <T>No contracts recorded.</T>
          </p>
        )}
        {!!contracts.data?.length && (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>
                  <T>Reference</T>
                </TableHead>
                <TableHead>
                  <T>Type</T>
                </TableHead>
                <TableHead>
                  <T>Starts</T>
                </TableHead>
                <TableHead>
                  <T>Ends</T>
                </TableHead>
                <TableHead>
                  <T>Status</T>
                </TableHead>
                {editable && (
                  <TableHead>
                    <span className='sr-only'>
                      <T>Actions</T>
                    </span>
                  </TableHead>
                )}
              </TableRow>
            </TableHeader>
            <TableBody>
              {contracts.data.map((contract) => (
                <TableRow key={contract.id}>
                  <TableCell>{contract.reference}</TableCell>
                  <TableCell>{kinds[contract.kind]}</TableCell>
                  <TableCell>{formatDate(contract.starts_on)}</TableCell>
                  <TableCell>
                    {contract.ends_on
                      ? formatDate(contract.ends_on)
                      : tr('Open-ended')}
                  </TableCell>
                  <TableCell>
                    {contract.terminated_on ? (
                      <span title={contract.termination_reason ?? undefined}>
                        <T>Terminated</T> {formatDate(contract.terminated_on)}
                        {contract.termination_reason && (
                          <span className='block text-xs text-muted-foreground'>
                            {contract.termination_reason}
                          </span>
                        )}
                      </span>
                    ) : (
                      'Active'
                    )}
                  </TableCell>
                  {editable && (
                    <TableCell className='space-x-1 text-end whitespace-nowrap'>
                      {!contract.terminated_on && (
                        <>
                          <Button
                            size='sm'
                            variant='ghost'
                            onClick={() => open({ mode: 'amend', contract })}
                          >
                            <T>Amend</T>
                          </Button>
                          <Button
                            size='sm'
                            variant='ghost'
                            onClick={() =>
                              open({ mode: 'terminate', contract })
                            }
                          >
                            <T>Terminate</T>
                          </Button>
                        </>
                      )}
                      <Button
                        size='sm'
                        variant='ghost'
                        onClick={() => open({ mode: 'renew', contract })}
                      >
                        <T>Renew</T>
                      </Button>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
      <Dialog
        open={!!dialog}
        onOpenChange={(value) => {
          if (!save.isPending && !value) setDialog(null)
        }}
      >
        <DialogContent>
          {dialog && (
            <>
              <DialogHeader>
                <DialogTitle>{TITLES[dialog.mode]}</DialogTitle>
                <DialogDescription>
                  {dialog.mode === 'terminate'
                    ? tr(
                        'Ends the contract on the given date. The reason is kept in the audit log. This cannot be undone.'
                      )
                    : dialog.mode === 'amend'
                      ? tr(
                          'Change the reference, type or end date. The start date and history are preserved.'
                        )
                      : tr(
                          'Fixed-term contracts and internships require an end date.'
                        )}
                </DialogDescription>
              </DialogHeader>
              <form
                onSubmit={submit}
                className='grid gap-4'
                key={`${dialog.mode}-${current?.id ?? 'new'}`}
              >
                {dialog.mode === 'terminate' ? (
                  <>
                    <div className='space-y-2'>
                      <Label htmlFor='terminated_on'>
                        <T>Termination date</T>
                      </Label>
                      <Input
                        id='terminated_on'
                        name='terminated_on'
                        type='date'
                        min={current?.starts_on}
                        required
                      />
                    </div>
                    <div className='space-y-2'>
                      <Label htmlFor='reason'>
                        <T>Reason</T>
                      </Label>
                      <Input
                        id='reason'
                        name='reason'
                        maxLength={500}
                        required
                      />
                    </div>
                  </>
                ) : (
                  <>
                    <div className='space-y-2'>
                      <Label htmlFor='reference'>
                        <T>Contract reference</T>
                      </Label>
                      <Input
                        id='reference'
                        name='reference'
                        maxLength={120}
                        defaultValue={
                          dialog.mode === 'amend' ? current?.reference : ''
                        }
                        required
                      />
                    </div>
                    <div className='space-y-2'>
                      <Label htmlFor='kind'>
                        <T>Contract type</T>
                      </Label>
                      <select
                        id='kind'
                        name='kind'
                        defaultValue={current?.kind ?? 'permanent'}
                        className='h-9 w-full rounded-md border border-input bg-background px-2 text-sm'
                      >
                        {Object.entries(kinds).map(([value, name]) => (
                          <option key={value} value={value}>
                            {name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className='grid gap-4 sm:grid-cols-2'>
                      {dialog.mode !== 'amend' && (
                        <div className='space-y-2'>
                          <Label htmlFor='starts_on'>
                            <T>Start date</T>
                          </Label>
                          <Input
                            id='starts_on'
                            name='starts_on'
                            type='date'
                            defaultValue={
                              dialog.mode === 'renew'
                                ? nextDay(current?.ends_on ?? null)
                                : ''
                            }
                            required
                          />
                        </div>
                      )}
                      <div className='space-y-2'>
                        <Label htmlFor='ends_on'>
                          <T>End date</T>
                        </Label>
                        <Input
                          id='ends_on'
                          name='ends_on'
                          type='date'
                          defaultValue={
                            dialog.mode === 'amend'
                              ? (current?.ends_on ?? '')
                              : ''
                          }
                        />
                      </div>
                    </div>
                  </>
                )}
                {save.isError && (
                  <p role='alert' className='text-sm text-destructive'>
                    {save.error.message}
                  </p>
                )}
                <Button
                  className='justify-self-end'
                  variant={
                    dialog.mode === 'terminate' ? 'destructive' : 'default'
                  }
                  disabled={save.isPending}
                >
                  {save.isPending
                    ? tr('Saving…')
                    : dialog.mode === 'terminate'
                      ? tr('Terminate contract')
                      : tr('Save contract')}
                </Button>
              </form>
            </>
          )}
        </DialogContent>
      </Dialog>
    </Card>
  )
}

export function EmployeeProfile({
  employeeId,
  session,
}: {
  employeeId: string
  session: Session
}) {
  const employee = useQuery({
    queryKey: ['hrms', 'employee', employeeId],
    queryFn: () => api<Employee>(`/employees/${employeeId}`),
  })
  const record = employee.data
  const people = useEmployeeLookup()
  return (
    <Main id='content' className='space-y-5'>
      <Button variant='outline' asChild>
        <Link to='/employees'>
          <ArrowLeft aria-hidden /> <T>Employees</T>
        </Link>
      </Button>
      {employee.isPending && <Skeleton className='h-32 w-full' />}
      {employee.isError && (
        <p role='alert' className='text-sm text-destructive'>
          {employee.error.message}
        </p>
      )}
      {record && (
        <>
          <div className='flex flex-wrap items-center gap-3'>
            <h1 className='text-3xl font-semibold tracking-tight'>
              {record.first_name} {record.last_name}
            </h1>
            <StatusBadge status={record.status} />
          </div>
          <Tabs defaultValue='overview'>
            <TabsList className='h-auto flex-wrap justify-start'>
              <TabsTrigger value='overview'>
                <T>Overview</T>
              </TabsTrigger>
              <TabsTrigger value='personal'>
                <T>Personal & contacts</T>
              </TabsTrigger>
              {session.access.contract_read && (
                <TabsTrigger value='contracts'>
                  <T>Contracts</T>
                </TabsTrigger>
              )}
              {(session.resources.salary_record?.read ||
                session.resources.compensation?.read) && (
                <TabsTrigger value='pay'>
                  <T>Compensation</T>
                </TabsTrigger>
              )}
              {session.resources.document?.read && (
                <TabsTrigger value='documents'>
                  <T>Documents</T>
                </TabsTrigger>
              )}
              {session.resources.leave_request?.read && (
                <TabsTrigger value='leave'>
                  <T>Leave</T>
                </TabsTrigger>
              )}
              {session.resources.asset_assignment?.read && (
                <TabsTrigger value='assets'>
                  <T>Assets</T>
                </TabsTrigger>
              )}
              {session.resources.enrolment?.read && (
                <TabsTrigger value='training'>
                  <T>Training</T>
                </TabsTrigger>
              )}
              {session.resources.review?.read && (
                <TabsTrigger value='performance'>
                  <T>Performance</T>
                </TabsTrigger>
              )}
              {session.resources.checklist_task?.read && (
                <TabsTrigger value='lifecycle'>
                  <T>Lifecycle</T>
                </TabsTrigger>
              )}
              {session.resources.custom_value?.read && (
                <TabsTrigger value='custom'>
                  <T>Custom fields</T>
                </TabsTrigger>
              )}
            </TabsList>
            <TabsContent value='overview' className='mt-4'>
              <Card>
                <CardHeader>
                  <CardTitle>
                    <T>Employment details</T>
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <dl className='grid gap-4 sm:grid-cols-2 lg:grid-cols-3'>
                    {[
                      ['Employee ID', `EMP-${record.number}`],
                      ['Work email', record.work_email],
                      ['Job title', record.job_title],
                      ['Department', record.department ?? tr('Unassigned')],
                      [
                        'Reports to',
                        people.data?.find((p) => p.id === record.manager_id)
                          ?.name ?? tr('No manager'),
                      ],
                      ['Hire date', record.hire_date],
                    ].map(([label, value]) => (
                      <div key={label}>
                        <dt className='text-sm text-muted-foreground'>
                          {label}
                        </dt>
                        <dd className='font-medium'>{value}</dd>
                      </div>
                    ))}
                  </dl>
                </CardContent>
              </Card>
            </TabsContent>
            <TabsContent value='personal' className='mt-4 space-y-6'>
              <PersonalDetails employeeId={employeeId} />
              <ContactsAndBank employeeId={employeeId} />
            </TabsContent>
            {session.access.contract_read && (
              <TabsContent value='contracts' className='mt-4'>
                <Contracts
                  key={employeeId}
                  employeeId={employeeId}
                  editable={session.access.contract_write}
                />
              </TabsContent>
            )}
            <TabsContent value='pay' className='mt-4 space-y-6'>
              <ResourceTable
                kind='compensation'
                ownerId={employeeId}
                title='Current compensation'
                pageSize={5}
              />
              <ResourceTable
                kind='salary_record'
                ownerId={employeeId}
                title='Salary history'
                pageSize={10}
              />
            </TabsContent>
            <TabsContent value='documents' className='mt-4'>
              <DocumentList ownerId={employeeId} />
            </TabsContent>
            <TabsContent value='leave' className='mt-4 space-y-4'>
              <BalanceCards employeeId={employeeId} />
              <ResourceTable
                kind='leave_request'
                ownerId={employeeId}
                pageSize={10}
              />
            </TabsContent>
            <TabsContent value='assets' className='mt-4'>
              <ResourceTable
                kind='asset_assignment'
                ownerId={employeeId}
                title='Equipment assignment history'
                pageSize={10}
              />
            </TabsContent>
            <TabsContent value='training' className='mt-4 space-y-6'>
              <ResourceTable
                kind='enrolment'
                ownerId={employeeId}
                title='Enrolments'
                pageSize={10}
              />
              <ResourceTable
                kind='certification'
                ownerId={employeeId}
                title='Certifications'
                pageSize={10}
              />
              <ResourceTable
                kind='employee_skill'
                ownerId={employeeId}
                title='Skills'
                pageSize={10}
              />
            </TabsContent>
            <TabsContent value='performance' className='mt-4 space-y-6'>
              <ResourceTable
                kind='review'
                ownerId={employeeId}
                title='Performance history'
                pageSize={10}
              />
              <ResourceTable
                kind='objective'
                ownerId={employeeId}
                title='Objectives'
                pageSize={10}
              />
            </TabsContent>
            <TabsContent value='lifecycle' className='mt-4'>
              <ResourceTable
                kind='checklist_task'
                ownerId={employeeId}
                title='Onboarding and offboarding tasks'
                pageSize={10}
              />
            </TabsContent>
            <TabsContent value='custom' className='mt-4'>
              <ResourceTable
                kind='custom_value'
                ownerId={employeeId}
                title='Custom fields'
                pageSize={10}
              />
            </TabsContent>
          </Tabs>
        </>
      )}
    </Main>
  )
}
