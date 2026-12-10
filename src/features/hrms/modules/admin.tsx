import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ROLES } from '@shared/resources.mjs'
import { UserPlus } from 'lucide-react'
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
import { api } from '../api'
import { formatDateTime, humanize } from '../kit/format'
import { useEmployeeLookup } from '../kit/hooks'
import { ModuleTabs } from '../kit/module-tabs'
import { useSession } from '../kit/session'
import { ErrorState, Section, Select } from '../kit/ui'

type Member = {
  id: string
  email: string
  role: string
  disabled: boolean
  employee: string | null
}
const roleOptions = (ROLES as string[]).map((r) => ({
  value: r,
  label: humanize(r),
}))

function AddMember({ close }: { close: () => void }) {
  const client = useQueryClient()
  const employees = useEmployeeLookup()
  const [form, setForm] = useState({
    email: '',
    password: '',
    role: 'employee',
    employee_id: '',
  })
  const add = useMutation({
    mutationFn: () =>
      api('/admin/members', 'POST', {
        ...form,
        employee_id: form.employee_id || null,
      }),
    onSuccess: () => {
      toast.success('User created')
      void client.invalidateQueries({ queryKey: ['hrms', 'members'] })
      close()
    },
  })
  return (
    <Dialog open onOpenChange={(o) => !o && close()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add user</DialogTitle>
          <DialogDescription>
            Employees and department managers must be linked to an employee
            record. Share the initial password through a secure channel.
          </DialogDescription>
        </DialogHeader>
        <form
          className='space-y-3'
          onSubmit={(e) => {
            e.preventDefault()
            add.mutate()
          }}
        >
          <div className='space-y-1'>
            <Label htmlFor='m-email'>Email *</Label>
            <Input
              id='m-email'
              type='email'
              required
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          </div>
          <div className='space-y-1'>
            <Label htmlFor='m-pw'>Initial password * (min 14 characters)</Label>
            <Input
              id='m-pw'
              type='password'
              required
              minLength={14}
              autoComplete='new-password'
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
            />
          </div>
          <div className='space-y-1'>
            <Label htmlFor='m-role'>Role *</Label>
            <Select
              id='m-role'
              label='Role'
              value={form.role}
              onChange={(role) => setForm({ ...form, role })}
              options={roleOptions}
            />
          </div>
          <div className='space-y-1'>
            <Label htmlFor='m-emp'>Linked employee</Label>
            <Select
              id='m-emp'
              label='Linked employee'
              value={form.employee_id}
              onChange={(employee_id) => setForm({ ...form, employee_id })}
              placeholder='None'
              options={(employees.data ?? []).map((e) => ({
                value: e.id,
                label: e.name,
              }))}
            />
          </div>
          {add.isError && (
            <p role='alert' className='text-sm text-destructive'>
              {add.error.message}
            </p>
          )}
          <div className='flex justify-end gap-2'>
            <Button type='button' variant='outline' onClick={close}>
              Cancel
            </Button>
            <Button disabled={add.isPending}>Create user</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function Members() {
  const session = useSession()
  const client = useQueryClient()
  const [adding, setAdding] = useState(false)
  const members = useQuery({
    queryKey: ['hrms', 'members'],
    queryFn: () => api<Member[]>('/admin/members'),
  })
  const change = useMutation({
    mutationFn: ({ id, role }: { id: string; role: string }) =>
      api(`/admin/members/${id}`, 'PATCH', { role }),
    onSuccess: () => {
      toast.success('Role updated')
      void client.invalidateQueries({ queryKey: ['hrms', 'members'] })
    },
    onError: (e: Error) => toast.error(e.message),
  })
  return (
    <Section
      title='Users and roles'
      description='Role-based access is enforced by the API. Role changes apply on the user’s next request.'
      actions={
        <Button size='sm' onClick={() => setAdding(true)}>
          <UserPlus aria-hidden /> Add user
        </Button>
      }
    >
      {members.isPending && <Skeleton className='h-32 w-full' />}
      {members.isError && <ErrorState error={members.error} />}
      {members.data && (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>User</TableHead>
              <TableHead>Employee</TableHead>
              <TableHead>Role</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {members.data.map((m) => (
              <TableRow key={m.id}>
                <TableCell className='font-medium'>
                  {m.email}
                  {m.email === session.email && (
                    <span className='ms-2 text-xs text-muted-foreground'>
                      (you)
                    </span>
                  )}
                </TableCell>
                <TableCell>{m.employee ?? '—'}</TableCell>
                <TableCell className='w-64'>
                  <Select
                    label={`Role for ${m.email}`}
                    value={m.role}
                    disabled={m.email === session.email || change.isPending}
                    onChange={(role) => change.mutate({ id: m.id, role })}
                    options={roleOptions}
                  />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {adding && <AddMember close={() => setAdding(false)} />}
    </Section>
  )
}

type AuditRow = {
  id: number
  action: string
  occurred_at: string
  detail: string | null
  actor: string
}
function AuditLog() {
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const log = useQuery({
    queryKey: ['hrms', 'audit', q, page],
    queryFn: () =>
      api<AuditRow[]>(
        `/audit?${new URLSearchParams({ q, page: String(page) })}`
      ),
  })
  return (
    <Section
      title='Audit log'
      description='Who did what and when, including access to sensitive records, file downloads and payroll actions.'
    >
      <div className='mb-3 flex gap-2'>
        <Input
          aria-label='Filter audit actions'
          placeholder='Filter by action, e.g. payroll'
          className='max-w-xs'
          value={q}
          onChange={(e) => {
            setQ(e.target.value)
            setPage(1)
          }}
        />
      </div>
      {log.isPending && <Skeleton className='h-32 w-full' />}
      {log.isError && <ErrorState error={log.error} />}
      {log.data && (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>When</TableHead>
                <TableHead>Actor</TableHead>
                <TableHead>Action</TableHead>
                <TableHead>Detail</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {log.data.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className='whitespace-nowrap'>
                    {formatDateTime(r.occurred_at)}
                  </TableCell>
                  <TableCell>{r.actor}</TableCell>
                  <TableCell className='font-mono text-xs'>
                    {r.action}
                  </TableCell>
                  <TableCell>{r.detail ?? ''}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <div className='mt-3 flex justify-end gap-2'>
            <Button
              size='sm'
              variant='outline'
              disabled={page === 1}
              onClick={() => setPage(page - 1)}
            >
              Previous
            </Button>
            <Button
              size='sm'
              variant='outline'
              disabled={log.data.length < 50}
              onClick={() => setPage(page + 1)}
            >
              Next
            </Button>
          </div>
        </>
      )}
    </Section>
  )
}

function Company() {
  const session = useSession()
  return (
    <Section
      title='Company profile'
      description='Country, currency and time zone are set when the company is provisioned and drive formatting, payroll package selection and reminders.'
    >
      <dl className='grid gap-4 sm:grid-cols-4'>
        {[
          ['Company', session.company_name],
          ['Country', session.country],
          ['Currency', session.currency],
          ['Time zone', session.time_zone],
        ].map(([k, v]) => (
          <div key={k}>
            <dt className='text-sm text-muted-foreground'>{k}</dt>
            <dd className='font-medium'>{v}</dd>
          </div>
        ))}
      </dl>
      <p className='mt-4 text-sm text-muted-foreground'>
        Additional legal entities, branches and locations are managed under
        Organization. To work in another company, sign out and sign in with that
        company’s code.
      </p>
    </Section>
  )
}

export function AdminPage() {
  const session = useSession()
  return (
    <ModuleTabs
      title='Administration'
      description='Users, roles, audit trail and company settings.'
      tabs={[
        {
          id: 'users',
          label: 'Users & roles',
          content: <Members />,
          visible: session.admin,
        },
        {
          id: 'audit',
          label: 'Audit log',
          content: <AuditLog />,
          visible: session.admin,
        },
        {
          id: 'company',
          label: 'Company',
          content: <Company />,
          visible: true,
        },
      ]}
    />
  )
}
