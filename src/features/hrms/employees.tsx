import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Download, Plus, Upload } from 'lucide-react'
import { toast } from 'sonner'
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
  EMPLOYEE_STATUSES,
  type Department,
  type Employee,
  type EmployeeInput,
  type EmployeeStatus,
  type Session,
} from './api'
import { tr } from './i18n/translate'
import { downloadBlob, humanize, parseCsv, toCsv } from './kit/format'
import { useEmployeeLookup } from './kit/hooks'
import { T } from './kit/i18n'
import { StatusBadge } from './kit/ui'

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
  const people = useEmployeeLookup()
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
      status: (EMPLOYEE_STATUSES as readonly string[]).includes(
        String(form.status)
      )
        ? (String(form.status) as EmployeeStatus)
        : 'active',
      manager_id: form.manager_id ? String(form.manager_id) : null,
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
            {employee ? tr('Edit employee') : tr('Add employee')}
          </DialogTitle>
          <DialogDescription>
            <T>Enter the employee’s work and employment details.</T>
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
                <Label htmlFor={field}>{tr(label)}</Label>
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
              <Label htmlFor='employee-status'>
                <T>Status</T>
              </Label>
              <select
                id='employee-status'
                name='status'
                className={selectClass}
                defaultValue={employee?.status ?? 'active'}
              >
                {EMPLOYEE_STATUSES.map((value) => (
                  <option key={value} value={value}>
                    {humanize(value)}
                  </option>
                ))}
              </select>
            </div>
            <div className='space-y-2'>
              <Label htmlFor='manager_id'>
                <T>Reports to</T>
              </Label>
              <select
                id='manager_id'
                name='manager_id'
                className={selectClass}
                defaultValue={employee?.manager_id ?? ''}
              >
                <option value=''>{tr('No manager')}</option>
                {(people.data ?? [])
                  .filter(
                    (p) => p.id !== employee?.id && p.status !== 'terminated'
                  )
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
              </select>
            </div>
          </div>
          {departments.isSuccess && (
            <div className='space-y-2'>
              <Label htmlFor='department_id'>
                <T>Department</T>
              </Label>
              <select
                id='department_id'
                name='department_id'
                className={selectClass}
                defaultValue={employee?.department_id ?? ''}
              >
                <option value=''>{tr('Unassigned')}</option>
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
              <T>Could not load departments.</T>{' '}
              <Button
                type='button'
                variant='link'
                onClick={() => void departments.refetch()}
              >
                <T>Retry</T>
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
              <T>Cancel</T>
            </Button>
            <Button disabled={save.isPending || !departments.isSuccess}>
              {save.isPending ? tr('Saving…') : tr('Save employee')}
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
  const [importing, setImporting] = useState(false)
  const queryClient = useQueryClient()
  async function exportCsv() {
    try {
      const rows: Employee[] = []
      for (let p = 1; p <= 40; p += 1) {
        const batch = await api<Directory>(
          `/employees?${new URLSearchParams({ page: String(p), q: search, ...(status ? { status } : {}) })}`
        )
        rows.push(...batch.items)
        if (rows.length >= batch.total) break
      }
      downloadBlob(
        'employees.csv',
        'text/csv',
        toCsv(
          [
            'Employee ID',
            'First name',
            'Last name',
            'Work email',
            'Job title',
            'Department',
            'Hire date',
            'Status',
          ],
          rows.map((e) => [
            `EMP-${e.number}`,
            e.first_name,
            e.last_name,
            e.work_email,
            e.job_title,
            e.department ?? '',
            e.hire_date,
            e.status,
          ])
        )
      )
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Export failed')
    }
  }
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
          <h1 className='text-3xl font-semibold tracking-tight'>
            <T>Employees</T>
          </h1>
          <p className='mt-1 text-sm text-muted-foreground'>
            <T>Workforce directory for</T> {session.company_name}.
          </p>
        </div>
        {session.access.employee_write && (
          <div className='flex gap-2'>
            <Button variant='outline' onClick={() => setImporting(true)}>
              <Upload aria-hidden /> <T>Import CSV</T>
            </Button>
            <Button onClick={() => setEditor(null)}>
              <Plus aria-hidden /> <T>Add employee</T>
            </Button>
          </div>
        )}
      </div>
      <div className='flex flex-wrap gap-2'>
        <Input
          aria-label={tr('Search employees')}
          className='w-64'
          placeholder={tr('Search name, email or job title')}
          value={search}
          maxLength={120}
          onChange={(event) => {
            setSearch(event.target.value)
            setPage(1)
          }}
        />
        <select
          aria-label={tr('Filter by status')}
          className='h-9 w-auto rounded-md border border-input bg-background px-2 text-sm shadow-xs'
          value={status}
          onChange={(event) => {
            setStatus(event.target.value)
            setPage(1)
          }}
        >
          <option value=''>{tr('All statuses')}</option>
          {EMPLOYEE_STATUSES.map((value) => (
            <option key={value} value={value}>
              {humanize(value)}
            </option>
          ))}
        </select>
        <Button
          variant='outline'
          size='sm'
          className='h-9'
          onClick={() => void exportCsv()}
        >
          <Download aria-hidden /> <T>Export CSV</T>
        </Button>
      </div>
      {directory.isError && (
        <div role='alert' className='text-sm text-destructive'>
          {directory.error.message}{' '}
          <Button variant='link' onClick={() => void directory.refetch()}>
            <T>Retry</T>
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
                  <TableHead>
                    <T>Employee</T>
                  </TableHead>
                  <TableHead>
                    <T>Job title</T>
                  </TableHead>
                  <TableHead>
                    <T>Department</T>
                  </TableHead>
                  <TableHead>
                    <T>Hire date</T>
                  </TableHead>
                  <TableHead>
                    <T>Status</T>
                  </TableHead>
                  {session.access.employee_write && (
                    <TableHead>
                      <span className='sr-only'>
                        <T>Actions</T>
                      </span>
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
                      <T>No employees found.</T>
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
                        <T>EMP-</T>
                        {employee.number} · {employee.work_email}
                      </p>
                    </TableCell>
                    <TableCell>{employee.job_title}</TableCell>
                    <TableCell>
                      {employee.department ?? tr('Unassigned')}
                    </TableCell>
                    <TableCell>{employee.hire_date}</TableCell>
                    <TableCell>
                      <StatusBadge status={employee.status} />
                    </TableCell>
                    {session.access.employee_write && (
                      <TableCell className='text-end'>
                        <Button
                          variant='ghost'
                          size='sm'
                          aria-label={`Edit ${employee.first_name} ${employee.last_name}`}
                          onClick={() => setEditor(employee)}
                        >
                          <T>Edit</T>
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
              {directory.data.total} <T>matching employees</T>
            </p>
            <div className='flex items-center gap-2'>
              <Button
                variant='outline'
                size='sm'
                disabled={page === 1}
                onClick={() => setPage(page - 1)}
              >
                <T>Previous</T>
              </Button>
              <span>
                <T>Page</T> {page} <T>of</T> {lastPage}
              </span>
              <Button
                variant='outline'
                size='sm'
                disabled={page >= lastPage}
                onClick={() => setPage(page + 1)}
              >
                <T>Next</T>
              </Button>
            </div>
          </div>
        </>
      )}
      {editor !== undefined && (
        <EmployeeEditor employee={editor} close={() => setEditor(undefined)} />
      )}
      {importing && (
        <ImportDialog
          close={() => {
            setImporting(false)
            void queryClient.invalidateQueries({ queryKey: ['hrms'] })
          }}
        />
      )}
    </Main>
  )
}

const IMPORT_COLUMNS = [
  'first_name',
  'last_name',
  'work_email',
  'job_title',
  'hire_date',
  'department',
  'status',
]

/** CSV import: validated row by row through the same API as the form. */
function ImportDialog({ close }: { close: () => void }) {
  const departments = useQuery({
    queryKey: ['hrms', 'departments'],
    queryFn: () => api<Department[]>('/departments'),
  })
  const [rows, setRows] = useState<string[][]>([])
  const [results, setResults] = useState<{ line: number; error?: string }[]>([])
  const [busy, setBusy] = useState(false)
  async function run() {
    setBusy(true)
    const out: { line: number; error?: string }[] = []
    for (const [index, row] of rows.entries()) {
      const record = Object.fromEntries(
        IMPORT_COLUMNS.map((c, i) => [c, (row[i] ?? '').trim()])
      )
      const department = departments.data?.find(
        (d) => d.name.toLowerCase() === record.department.toLowerCase()
      )
      try {
        await api('/employees', 'POST', {
          first_name: record.first_name,
          last_name: record.last_name,
          work_email: record.work_email,
          job_title: record.job_title,
          hire_date: record.hire_date,
          department_id: department?.id ?? null,
          status: (EMPLOYEE_STATUSES as readonly string[]).includes(
            record.status
          )
            ? record.status
            : 'active',
        })
        out.push({ line: index + 2 })
      } catch (error) {
        out.push({
          line: index + 2,
          error: error instanceof Error ? error.message : 'Failed',
        })
      }
    }
    setResults(out)
    setBusy(false)
  }
  const failed = results.filter((r) => r.error)
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && close()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            <T>Import employees</T>
          </DialogTitle>
          <DialogDescription>
            <T>Columns in order:</T> {IMPORT_COLUMNS.join(', ')}
            <T>
              . The first row must be a header. Dates use YYYY-MM-DD. Unknown
              departments are left unassigned.
            </T>
          </DialogDescription>
        </DialogHeader>
        <Input
          type='file'
          accept='.csv,text/csv'
          aria-label={tr('CSV file')}
          onChange={async (event) => {
            const file = event.target.files?.[0]
            if (!file) return
            setResults([])
            setRows(parseCsv(await file.text()).slice(1, 501))
          }}
        />
        {rows.length > 0 && results.length === 0 && (
          <p className='text-sm'>
            {rows.length} <T>rows ready to import.</T>
          </p>
        )}
        {results.length > 0 && (
          <div className='space-y-1 text-sm'>
            <p>
              {results.length - failed.length} <T>imported,</T> {failed.length}{' '}
              <T>failed.</T>
            </p>
            <ul className='max-h-40 overflow-y-auto text-destructive'>
              {failed.map((r) => (
                <li key={r.line}>
                  <T>Line</T> {r.line}: {r.error}
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className='flex justify-end gap-2'>
          <Button variant='outline' onClick={close} disabled={busy}>
            {results.length ? tr('Done') : tr('Cancel')}
          </Button>
          {results.length === 0 && (
            <Button
              disabled={busy || rows.length === 0 || !departments.isSuccess}
              onClick={() => void run()}
            >
              {busy ? tr('Importing…') : tr('Import')}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
