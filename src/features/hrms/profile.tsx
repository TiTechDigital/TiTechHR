import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ArrowLeft, Plus } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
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
import { Main } from '@/components/layout/main'
import { api, type Employee, type Session } from './api'

type Contract = {
  id: string
  reference: string
  kind: 'permanent' | 'fixed_term' | 'internship'
  starts_on: string
  ends_on: string | null
}
const kinds = {
  permanent: 'Permanent',
  fixed_term: 'Fixed term',
  internship: 'Internship',
}

function Contracts({
  employeeId,
  editable,
}: {
  employeeId: string
  editable: boolean
}) {
  const [open, setOpen] = useState(false)
  const queryClient = useQueryClient()
  const path = `/employees/${employeeId}/contracts`
  const key = ['hrms', 'contracts', employeeId]
  const contracts = useQuery({
    queryKey: key,
    queryFn: () => api<Contract[]>(`/employees/${employeeId}/contracts`),
  })
  const add = useMutation({
    mutationFn: (body: Omit<Contract, 'id'>) => api(path, 'POST', body),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: key }),
        queryClient.invalidateQueries({ queryKey: ['hrms', 'dashboard'] }),
      ])
      setOpen(false)
    },
  })
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    add.mutate({
      reference: String(form.get('reference')),
      kind: String(form.get('kind')) as Contract['kind'],
      starts_on: String(form.get('starts_on')),
      ends_on: String(form.get('ends_on')) || null,
    })
  }
  return (
    <Card>
      <CardHeader className='flex flex-row items-center justify-between gap-3'>
        <CardTitle>Contract history</CardTitle>
        {editable && (
          <Button
            variant='outline'
            onClick={() => {
              add.reset()
              setOpen(true)
            }}
          >
            <Plus aria-hidden /> Add contract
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
            No contracts recorded.
          </p>
        )}
        {!!contracts.data?.length && (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Reference</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Starts</TableHead>
                <TableHead>Ends</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {contracts.data.map((contract) => (
                <TableRow key={contract.id}>
                  <TableCell>{contract.reference}</TableCell>
                  <TableCell>{kinds[contract.kind]}</TableCell>
                  <TableCell>{contract.starts_on}</TableCell>
                  <TableCell>{contract.ends_on ?? 'Open-ended'}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
      <Dialog
        open={open}
        onOpenChange={(value) => {
          if (!add.isPending) setOpen(value)
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add employment contract</DialogTitle>
            <DialogDescription>
              Record the contract reference and effective dates. Fixed-term
              contracts and internships require an end date.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className='grid gap-4'>
            <div className='space-y-2'>
              <Label htmlFor='reference'>Contract reference</Label>
              <Input id='reference' name='reference' maxLength={120} required />
            </div>
            <div className='space-y-2'>
              <Label htmlFor='kind'>Contract type</Label>
              <select
                id='kind'
                name='kind'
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
              <div className='space-y-2'>
                <Label htmlFor='starts_on'>Start date</Label>
                <Input id='starts_on' name='starts_on' type='date' required />
              </div>
              <div className='space-y-2'>
                <Label htmlFor='ends_on'>End date</Label>
                <Input id='ends_on' name='ends_on' type='date' />
              </div>
            </div>
            {add.isError && (
              <p role='alert' className='text-sm text-destructive'>
                {add.error.message}
              </p>
            )}
            <Button className='justify-self-end' disabled={add.isPending}>
              {add.isPending ? 'Saving…' : 'Save contract'}
            </Button>
          </form>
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
  return (
    <Main id='content' className='space-y-5'>
      <Button variant='outline' asChild>
        <Link to='/employees'>
          <ArrowLeft aria-hidden /> Employees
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
            <Badge variant='outline' className='capitalize'>
              {record.status}
            </Badge>
          </div>
          <Card>
            <CardHeader>
              <CardTitle>Employment details</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className='grid gap-4 sm:grid-cols-2 lg:grid-cols-3'>
                {[
                  ['Employee ID', `EMP-${record.number}`],
                  ['Work email', record.work_email],
                  ['Job title', record.job_title],
                  ['Department', record.department ?? 'Unassigned'],
                  ['Hire date', record.hire_date],
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt className='text-sm text-muted-foreground'>{label}</dt>
                    <dd className='font-medium'>{value}</dd>
                  </div>
                ))}
              </dl>
            </CardContent>
          </Card>
          {session.access.contract_read && (
            <Contracts
              key={employeeId}
              employeeId={employeeId}
              editable={session.access.contract_write}
            />
          )}
        </>
      )}
    </Main>
  )
}
