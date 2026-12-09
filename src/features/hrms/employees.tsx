import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Plus } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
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
import {
  api,
  type Department,
  type Employee,
  type EmployeeInput,
  type Session,
} from './api'

type Directory = { items: Employee[]; total: number; page_size: number }
const selectClass =
  'h-9 w-full rounded-md border border-input bg-background px-2 text-sm shadow-xs'

function EmployeeEditor({
  employee,
  close,
}: {
  employee: Employee | null
  close: () => void
}) {
  const queryClient = useQueryClient()
  const departments = useQuery({
    queryKey: ['hrms', 'departments'],
    queryFn: () => api<Department[]>('/departments'),
  })
  const save = useMutation({
    mutationFn: (input: EmployeeInput) =>
      employee
        ? api(`/employees/${employee.id}`, 'PATCH', {
            ...input,
            revision: employee.revision,
          })
        : api('/employees', 'POST', input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['hrms'] })
      close()
    },
  })

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = Object.fromEntries(new FormData(event.currentTarget))
    save.mutate({
      first_name: String(form.first_name),
      last_name: String(form.last_name),
      work_email: String(form.work_email),
      job_title: String(form.job_title),
      hire_date: String(form.hire_date),
      department_id: form.department_id ? String(form.department_id) : null,
      status: form.status === 'inactive' ? 'inactive' : 'active',
    })
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !save.isPending) close()
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {employee ? 'Edit employee' : 'Add employee'}
          </DialogTitle>
          <DialogDescription>
            Enter the employee’s work and employment details.
          </DialogDescription>
        </DialogHeader>
        <form className='space-y-4' onSubmit={submit}>
          <div className='grid gap-4 sm:grid-cols-2'>
            {(
              [
                ['first_name', 'First name', 'text', 100],
                ['last_name', 'Last name', 'text', 100],
                ['work_email', 'Work email', 'email', 254],
                ['job_title', 'Job title', 'text', 120],
                ['hire_date', 'Hire date', 'date', undefined],
              ] as const
            ).map(([field, label, type, maximum]) => (
              <div key={field} className='space-y-2'>
                <Label htmlFor={field}>{label}</Label>
                <Input
                  id={field}
                  name={field}
                  type={type}
                  maxLength={maximum}
                  defaultValue={employee?.[field]}
                  required
                />
              </div>
            ))}
            <div className='space-y-2'>
              <Label htmlFor='employee-status'>Status</Label>
              <select
                id='employee-status'
                name='status'
                className={selectClass}
                defaultValue={employee?.status ?? 'active'}
              >
                <option value='active'>Active</option>
                <option value='inactive'>Inactive</option>
              </select>
            </div>
          </div>
          {departments.isSuccess && (
            <div className='space-y-2'>
              <Label htmlFor='department_id'>Department</Label>
              <select
                id='department_id'
                name='department_id'
                className={selectClass}
                defaultValue={employee?.department_id ?? ''}
              >
                <option value=''>Unassigned</option>
                {departments.data.map((department) => (
                  <option key={department.id} value={department.id}>
                    {department.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          {departments.isPending && <Skeleton className='h-9 w-full' />}
          {departments.isError && (
            <p role='alert' className='text-sm text-destructive'>
              Could not load departments.{' '}
              <Button
                type='button'
                variant='link'
                onClick={() => void departments.refetch()}
              >
                Retry
              </Button>
            </p>
          )}
          {save.isError && (
            <p role='alert' className='text-sm text-destructive'>
              {save.error.message}
            </p>
          )}
          <div className='flex justify-end gap-2'>
            <Button
              type='button'
              variant='outline'
              onClick={close}
              disabled={save.isPending}
            >
              Cancel
            </Button>
            <Button disabled={save.isPending || !departments.isSuccess}>
              {save.isPending ? 'Saving…' : 'Save employee'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function EmployeeDirectory({ session }: { session: Session }) {
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [editor, setEditor] = useState<Employee | null | undefined>(undefined)
  const directory = useQuery({
    queryKey: ['hrms', 'employees', page, search, status],
    queryFn: () => {
      const parameters = new URLSearchParams({ page: String(page), q: search })
      if (status) parameters.set('status', status)
      return api<Directory>(`/employees?${parameters}`)
    },
  })
  const lastPage = Math.max(
    1,
    Math.ceil((directory.data?.total ?? 0) / (directory.data?.page_size ?? 25))
  )

  return (
    <Main id='content' className='space-y-5'>
      <div className='flex flex-wrap items-start justify-between gap-3'>
        <div>
          <h1 className='text-3xl font-semibold tracking-tight'>Employees</h1>
          <p className='mt-1 text-sm text-muted-foreground'>
            Workforce directory for {session.company_name}.
          </p>
        </div>
        {session.access.employee_write && (
          <Button onClick={() => setEditor(null)}>
            <Plus aria-hidden /> Add employee
          </Button>
        )}
      </div>
      <div className='flex flex-wrap gap-2'>
        <Input
          aria-label='Search employees'
          className='max-w-xs'
          placeholder='Search name, email or job title'
          value={search}
          maxLength={120}
          onChange={(event) => {
            setSearch(event.target.value)
            setPage(1)
          }}
        />
        <select
          aria-label='Filter by status'
          className={`${selectClass} w-auto`}
          value={status}
          onChange={(event) => {
            setStatus(event.target.value)
            setPage(1)
          }}
        >
          <option value=''>All statuses</option>
          <option value='active'>Active</option>
          <option value='inactive'>Inactive</option>
        </select>
      </div>
      {directory.isError && (
        <div role='alert' className='text-sm text-destructive'>
          {directory.error.message}{' '}
          <Button variant='link' onClick={() => void directory.refetch()}>
            Retry
          </Button>
        </div>
      )}
      {directory.isPending && <Skeleton className='h-32 w-full' />}
      {directory.data && (
        <>
          <div className='rounded-md border'>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Employee</TableHead>
                  <TableHead>Job title</TableHead>
                  <TableHead>Department</TableHead>
                  <TableHead>Hire date</TableHead>
                  <TableHead>Status</TableHead>
                  {session.access.employee_write && (
                    <TableHead>
                      <span className='sr-only'>Actions</span>
                    </TableHead>
                  )}
                </TableRow>
              </TableHeader>
              <TableBody>
                {directory.data.items.length === 0 && (
                  <TableRow>
                    <TableCell
                      colSpan={session.access.employee_write ? 6 : 5}
                      className='py-8 text-center text-muted-foreground'
                    >
                      No employees found.
                    </TableCell>
                  </TableRow>
                )}
                {directory.data.items.map((employee) => (
                  <TableRow key={employee.id}>
                    <TableCell>
                      <Link
                        to='/employees/$employeeId'
                        params={{ employeeId: employee.id }}
                        className='font-medium hover:underline'
                      >
                        {employee.first_name} {employee.last_name}
                      </Link>
                      <p className='text-xs text-muted-foreground'>
                        EMP-{employee.number} · {employee.work_email}
                      </p>
                    </TableCell>
                    <TableCell>{employee.job_title}</TableCell>
                    <TableCell>{employee.department ?? 'Unassigned'}</TableCell>
                    <TableCell>{employee.hire_date}</TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          employee.status === 'active' ? 'secondary' : 'outline'
                        }
                        className='capitalize'
                      >
                        {employee.status}
                      </Badge>
                    </TableCell>
                    {session.access.employee_write && (
                      <TableCell className='text-end'>
                        <Button
                          variant='ghost'
                          size='sm'
                          aria-label={`Edit ${employee.first_name} ${employee.last_name}`}
                          onClick={() => setEditor(employee)}
                        >
                          Edit
                        </Button>
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <div className='flex flex-wrap items-center justify-between gap-2 text-sm'>
            <p className='text-muted-foreground'>
              {directory.data.total} matching employees
            </p>
            <div className='flex items-center gap-2'>
              <Button
                variant='outline'
                size='sm'
                disabled={page === 1}
                onClick={() => setPage(page - 1)}
              >
                Previous
              </Button>
              <span>
                Page {page} of {lastPage}
              </span>
              <Button
                variant='outline'
                size='sm'
                disabled={page >= lastPage}
                onClick={() => setPage(page + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        </>
      )}
      {editor !== undefined && (
        <EmployeeEditor employee={editor} close={() => setEditor(undefined)} />
      )}
    </Main>
  )
}
