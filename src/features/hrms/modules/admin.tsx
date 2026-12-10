import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ROLES } from '@shared/resources.mjs'
import { MoreHorizontal, UserPlus } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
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
import { tr } from '../i18n/translate'
import { formatDateTime, humanize } from '../kit/format'
import { useEmployeeLookup } from '../kit/hooks'
import { T } from '../kit/i18n'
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
      toast.success(tr('User created'))
      void client.invalidateQueries({ queryKey: ['hrms', 'members'] })
      close()
    },
  })
  return (
    <Dialog open onOpenChange={(o) => !o && close()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            <T>Add user</T>
          </DialogTitle>
          <DialogDescription>
            <T>
              Employees and department managers must be linked to an employee
              record. Share the initial password through a secure channel.
            </T>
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
            <Label htmlFor='m-email'>
              <T>Email *</T>
            </Label>
            <Input
              id='m-email'
              type='email'
              required
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          </div>
          <div className='space-y-1'>
            <Label htmlFor='m-pw'>
              <T>Initial password * (min 14 characters)</T>
            </Label>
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
            <Label htmlFor='m-role'>
              <T>Role *</T>
            </Label>
            <Select
              id='m-role'
              label='Role'
              value={form.role}
              onChange={(role) => setForm({ ...form, role })}
              options={roleOptions}
            />
          </div>
          <div className='space-y-1'>
            <Label htmlFor='m-emp'>
              <T>Linked employee</T>
            </Label>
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
              <T>Cancel</T>
            </Button>
            <Button disabled={add.isPending}>
              <T>Create user</T>
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

type MemberAction = { member: Member; kind: 'password' | 'status' | 'mfa' }

function MemberActionDialog({
  action,
  close,
}: {
  action: MemberAction
  close: () => void
}) {
  const client = useQueryClient()
  const { member, kind } = action
  const [password, setPassword] = useState('')
  const run = useMutation({
    mutationFn: () => {
      const base = `/admin/members/${member.id}`
      if (kind === 'password')
        return api(`${base}/reset-password`, 'POST', { password })
      if (kind === 'mfa') return api(`${base}/mfa-reset`, 'POST', {})
      return api(`${base}/status`, 'POST', { disabled: !member.disabled })
    },
    onSuccess: () => {
      toast.success(
        kind === 'password'
          ? 'Password reset. The user must choose a new one at next sign-in.'
          : kind === 'mfa'
            ? 'Two-factor authentication reset'
            : member.disabled
              ? 'User enabled'
              : 'User disabled and signed out'
      )
      void client.invalidateQueries({ queryKey: ['hrms', 'members'] })
      close()
    },
  })
  const title =
    kind === 'password'
      ? 'Reset password'
      : kind === 'mfa'
        ? 'Reset two-factor authentication'
        : member.disabled
          ? 'Enable user'
          : 'Disable user'
  const text =
    kind === 'password'
      ? 'Set a temporary password and share it through a secure channel. All sessions of this user are signed out and a new password is required at next sign-in.'
      : kind === 'mfa'
        ? 'Removes the authenticator for this user, for example after a lost phone. They can enrol again from Settings.'
        : member.disabled
          ? 'Allows this user to sign in again.'
          : 'Signs the user out everywhere and blocks sign-in. Their records are kept.'
  return (
    <Dialog open onOpenChange={(open) => !open && !run.isPending && close()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {title}: {member.email}
          </DialogTitle>
          <DialogDescription>{text}</DialogDescription>
        </DialogHeader>
        <form
          className='grid gap-4'
          onSubmit={(e) => {
            e.preventDefault()
            run.mutate()
          }}
        >
          {kind === 'password' && (
            <div className='space-y-2'>
              <Label htmlFor='temp_password'>
                <T>Temporary password</T>
              </Label>
              <Input
                id='temp_password'
                type='password'
                autoComplete='new-password'
                minLength={14}
                maxLength={256}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <p className='text-xs text-muted-foreground'>
                <T>At least 14 characters.</T>
              </p>
            </div>
          )}
          {run.isError && (
            <p role='alert' className='text-sm text-destructive'>
              {run.error.message}
            </p>
          )}
          <Button
            className='justify-self-end'
            variant={kind === 'password' ? 'default' : 'destructive'}
            disabled={run.isPending}
          >
            {run.isPending ? tr('Working…') : title}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function Members() {
  const session = useSession()
  const client = useQueryClient()
  const [adding, setAdding] = useState(false)
  const [action, setAction] = useState<MemberAction | null>(null)
  const members = useQuery({
    queryKey: ['hrms', 'members'],
    queryFn: () => api<Member[]>('/admin/members'),
  })
  const change = useMutation({
    mutationFn: ({ id, role }: { id: string; role: string }) =>
      api(`/admin/members/${id}`, 'PATCH', { role }),
    onSuccess: () => {
      toast.success(tr('Role updated'))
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
          <UserPlus aria-hidden /> <T>Add user</T>
        </Button>
      }
    >
      {members.isPending && <Skeleton className='h-32 w-full' />}
      {members.isError && <ErrorState error={members.error} />}
      {members.data && (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>
                <T>User</T>
              </TableHead>
              <TableHead>
                <T>Employee</T>
              </TableHead>
              <TableHead>
                <T>Role</T>
              </TableHead>
              <TableHead>
                <span className='sr-only'>
                  <T>Actions</T>
                </span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {members.data.map((m) => (
              <TableRow key={m.id}>
                <TableCell className='font-medium'>
                  {m.email}
                  {m.email === session.email && (
                    <span className='ms-2 text-xs text-muted-foreground'>
                      <T>(you)</T>
                    </span>
                  )}
                  {m.disabled && (
                    <span className='ms-2 rounded bg-destructive/10 px-1.5 py-0.5 text-xs text-destructive'>
                      <T>Disabled</T>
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
                <TableCell className='w-12 text-end'>
                  {m.email !== session.email && (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant='ghost'
                          size='icon'
                          aria-label={`Account actions for ${m.email}`}
                        >
                          <MoreHorizontal aria-hidden />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align='end'>
                        <DropdownMenuItem
                          onClick={() =>
                            setAction({ member: m, kind: 'password' })
                          }
                        >
                          <T>Reset password</T>
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => setAction({ member: m, kind: 'mfa' })}
                        >
                          <T>Reset two-factor</T>
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          variant='destructive'
                          onClick={() =>
                            setAction({ member: m, kind: 'status' })
                          }
                        >
                          {m.disabled ? tr('Enable user') : tr('Disable user')}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {action && (
        <MemberActionDialog action={action} close={() => setAction(null)} />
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
          aria-label={tr('Filter audit actions')}
          placeholder={tr('Filter by action, e.g. payroll')}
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
                <TableHead>
                  <T>When</T>
                </TableHead>
                <TableHead>
                  <T>Actor</T>
                </TableHead>
                <TableHead>
                  <T>Action</T>
                </TableHead>
                <TableHead>
                  <T>Detail</T>
                </TableHead>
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
              <T>Previous</T>
            </Button>
            <Button
              size='sm'
              variant='outline'
              disabled={log.data.length < 50}
              onClick={() => setPage(page + 1)}
            >
              <T>Next</T>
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
        <T>
          Additional legal entities, branches and locations are managed under
          Organization. To work in another company, sign out and sign in with
          that company’s code.
        </T>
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
