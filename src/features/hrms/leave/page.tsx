import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarDays, Plus } from 'lucide-react'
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Main } from '@/components/layout/main'
import { api, type Session } from '../api'
import { LeaveSettings } from './settings'
import {
  type LeaveBalance,
  type LeaveRequest,
  type LeaveStatus,
  type OwnLeave,
} from './types'

const statuses = ['pending', 'approved', 'rejected', 'withdrawn'] as const
const selectStyle =
  'h-9 w-full rounded-md border border-input bg-background px-2 text-sm'
const formatDate = (date: string) =>
  new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeZone: 'UTC',
  }).format(new Date(date))

function BalanceTable({ balances }: { balances: LeaveBalance[] }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Leave type</TableHead>
          <TableHead>Allocated</TableHead>
          <TableHead>Reserved</TableHead>
          <TableHead>Approved</TableHead>
          <TableHead>Available</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {balances.map((balance) => (
          <TableRow key={balance.type_id}>
            <TableCell>{balance.name}</TableCell>
            <TableCell>{balance.allocated}</TableCell>
            <TableCell>{balance.pending}</TableCell>
            <TableCell>{balance.approved}</TableCell>
            <TableCell className='font-semibold'>{balance.available}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

function RequestForm({
  balances,
  year,
  close,
}: {
  balances: LeaveBalance[]
  year: number
  close: () => void
}) {
  const client = useQueryClient()
  const submit = useMutation({
    mutationFn: (body: {
      type_id: string
      starts_on: string
      ends_on: string
    }) => api('/leave/requests', 'POST', body),
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ['leave'] }),
        client.invalidateQueries({ queryKey: ['hrms', 'dashboard'] }),
      ])
      close()
    },
  })
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    submit.mutate({
      type_id: String(form.get('type_id')),
      starts_on: String(form.get('starts_on')),
      ends_on: String(form.get('ends_on')),
    })
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !submit.isPending) close()
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Request leave</DialogTitle>
          <DialogDescription>
            Both dates count toward your balance. Requests use calendar days,
            including weekends and holidays.
          </DialogDescription>
        </DialogHeader>
        <form className='space-y-4' onSubmit={handleSubmit}>
          <div className='space-y-2'>
            <Label htmlFor='request-type'>Leave type</Label>
            <select
              id='request-type'
              name='type_id'
              className={selectStyle}
              required
            >
              {balances
                .filter((row) => row.available > 0)
                .map((row) => (
                  <option key={row.type_id} value={row.type_id}>
                    {row.name} ({row.available} days available)
                  </option>
                ))}
            </select>
          </div>
          <div className='grid gap-3 sm:grid-cols-2'>
            <div className='space-y-2'>
              <Label htmlFor='leave-start'>First day</Label>
              <Input
                id='leave-start'
                name='starts_on'
                type='date'
                min={`${year}-01-01`}
                max={`${year}-12-31`}
                required
              />
            </div>
            <div className='space-y-2'>
              <Label htmlFor='leave-end'>Last day</Label>
              <Input
                id='leave-end'
                name='ends_on'
                type='date'
                min={`${year}-01-01`}
                max={`${year}-12-31`}
                required
              />
            </div>
          </div>
          {submit.error && (
            <p role='alert' className='text-sm text-destructive'>
              {submit.error.message}
            </p>
          )}
          <div className='flex justify-end gap-2'>
            <Button
              type='button'
              variant='outline'
              onClick={close}
              disabled={submit.isPending}
            >
              Cancel
            </Button>
            <Button disabled={submit.isPending}>
              {submit.isPending ? 'Submitting…' : 'Submit request'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function Requests({ year, review }: { year: number; review: boolean }) {
  const client = useQueryClient()
  const [status, setStatus] = useState<LeaveStatus | ''>(
    review ? 'pending' : ''
  )
  const [page, setPage] = useState(1)
  const [action, setAction] = useState<{
    item: LeaveRequest
    status: Exclude<LeaveStatus, 'pending'>
  }>()
  const endpoint = review ? 'review' : 'requests'
  const query = useQuery({
    queryKey: ['leave', endpoint, year, page, status],
    queryFn: () =>
      api<{ items: LeaveRequest[]; has_next: boolean }>(
        `/leave/${endpoint}?year=${year}&page=${page}${status ? `&status=${status}` : ''}`
      ),
  })
  const decide = useMutation({
    mutationFn: ({ item, status }: NonNullable<typeof action>) =>
      api(`/leave/requests/${item.id}`, 'PATCH', { status }),
    onSuccess: async () => {
      setAction(undefined)
      await Promise.all([
        client.invalidateQueries({ queryKey: ['leave'] }),
        client.invalidateQueries({ queryKey: ['hrms', 'dashboard'] }),
      ])
    },
  })
  const close = () => {
    if (!decide.isPending) {
      setAction(undefined)
      decide.reset()
    }
  }
  return (
    <Card>
      <CardHeader className='flex flex-wrap items-center justify-between gap-3 sm:flex-row'>
        <CardTitle>{review ? 'Approval inbox' : 'Request history'}</CardTitle>
        <select
          aria-label='Filter by request status'
          className={`${selectStyle} capitalize sm:w-auto`}
          value={status}
          onChange={(event) => {
            setStatus(event.target.value as LeaveStatus | '')
            setPage(1)
          }}
        >
          <option value=''>All statuses</option>
          {statuses.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
      </CardHeader>
      <CardContent className='space-y-4'>
        {query.isPending && <Skeleton className='h-24' />}
        {query.error && (
          <p role='alert' className='text-sm text-destructive'>
            {query.error.message}{' '}
            <Button variant='link' onClick={() => void query.refetch()}>
              Retry
            </Button>
          </p>
        )}
        {query.data?.items.length === 0 && (
          <p className='text-sm text-muted-foreground'>
            No leave requests match the selected year and status.
          </p>
        )}
        {!!query.data?.items.length && (
          <Table>
            <TableHeader>
              <TableRow>
                {review && <TableHead>Employee</TableHead>}
                <TableHead>Leave type</TableHead>
                <TableHead>Dates</TableHead>
                <TableHead>Days</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className='text-end'>Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {query.data.items.map((item) => (
                <TableRow key={item.id}>
                  {review && (
                    <TableCell>
                      {item.first_name} {item.last_name}
                    </TableCell>
                  )}
                  <TableCell>{item.type_name}</TableCell>
                  <TableCell>
                    {formatDate(item.starts_on)} – {formatDate(item.ends_on)}
                  </TableCell>
                  <TableCell>{item.days}</TableCell>
                  <TableCell>
                    <Badge
                      variant={
                        item.status === 'approved' ? 'default' : 'secondary'
                      }
                      className='capitalize'
                    >
                      {item.status}
                    </Badge>
                  </TableCell>
                  <TableCell className='text-end'>
                    {item.status === 'pending' &&
                      (review ? (
                        <>
                          <Button
                            size='sm'
                            variant='ghost'
                            onClick={() =>
                              setAction({ item, status: 'rejected' })
                            }
                          >
                            Reject
                          </Button>
                          <Button
                            size='sm'
                            variant='outline'
                            onClick={() =>
                              setAction({ item, status: 'approved' })
                            }
                          >
                            Approve
                          </Button>
                        </>
                      ) : (
                        <Button
                          size='sm'
                          variant='outline'
                          onClick={() =>
                            setAction({ item, status: 'withdrawn' })
                          }
                        >
                          Withdraw
                        </Button>
                      ))}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        {(page > 1 || query.data?.has_next) && (
          <div className='flex justify-end gap-2'>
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
              disabled={!query.data?.has_next}
              onClick={() => setPage(page + 1)}
            >
              Next
            </Button>
          </div>
        )}
      </CardContent>
      <Dialog
        open={Boolean(action)}
        onOpenChange={(open) => {
          if (!open) close()
        }}
      >
        {action && (
          <DialogContent>
            <DialogHeader>
              <DialogTitle>
                {
                  {
                    approved: 'Approve',
                    rejected: 'Reject',
                    withdrawn: 'Withdraw',
                  }[action.status]
                }{' '}
                leave request?
              </DialogTitle>
              <DialogDescription>
                {action.item.type_name} · {formatDate(action.item.starts_on)} –{' '}
                {formatDate(action.item.ends_on)} · {action.item.days} calendar{' '}
                {action.item.days === 1 ? 'day' : 'days'}
              </DialogDescription>
            </DialogHeader>
            {decide.error && (
              <p role='alert' className='text-sm text-destructive'>
                {decide.error.message}
              </p>
            )}
            <div className='flex justify-end gap-2'>
              <Button
                variant='outline'
                onClick={close}
                disabled={decide.isPending}
              >
                Cancel
              </Button>
              <Button
                onClick={() => decide.mutate(action)}
                disabled={decide.isPending}
              >
                {decide.isPending ? 'Saving…' : 'Confirm'}
              </Button>
            </div>
          </DialogContent>
        )}
      </Dialog>
    </Card>
  )
}

export function LeavePage({ session }: { session: Session }) {
  const currentYear = Number(
    new Intl.DateTimeFormat('en', {
      year: 'numeric',
      timeZone: session.time_zone,
    }).format()
  )
  const [year, setYear] = useState(currentYear)
  const [requestOpen, setRequestOpen] = useState(false)
  const own = useQuery({
    queryKey: ['leave', 'balances', year],
    queryFn: () => api<OwnLeave>(`/leave/balances?year=${year}`),
  })
  const data = own.data
  return (
    <Main id='content' className='space-y-5'>
      <div className='flex flex-wrap items-end justify-between gap-3'>
        <div>
          <h1 className='flex items-center gap-2 text-3xl font-semibold tracking-tight'>
            <CalendarDays className='size-6' aria-hidden /> Leave
          </h1>
          <p className='mt-1 text-sm text-muted-foreground'>
            Manage time away from work and track decisions.
          </p>
        </div>
        <form
          className='flex items-end gap-2'
          onSubmit={(event) => {
            event.preventDefault()
            const value = Number(new FormData(event.currentTarget).get('year'))
            if (Number.isInteger(value) && value >= 2000 && value <= 2200)
              setYear(value)
          }}
        >
          <div className='space-y-1'>
            <Label htmlFor='leave-year'>Calendar year</Label>
            <Input
              id='leave-year'
              name='year'
              type='number'
              min={2000}
              max={2200}
              defaultValue={currentYear}
              required
              className='w-28'
            />
          </div>
          <Button variant='outline'>Apply</Button>
        </form>
      </div>
      <Tabs defaultValue={session.access.leave_review ? 'review' : 'mine'}>
        <TabsList className='max-w-full flex-wrap'>
          <TabsTrigger value='mine'>My leave</TabsTrigger>
          {session.access.leave_review && (
            <TabsTrigger value='review'>Approvals</TabsTrigger>
          )}
          {session.access.leave_admin && (
            <TabsTrigger value='settings'>Types and allocations</TabsTrigger>
          )}
        </TabsList>
        <TabsContent value='mine' className='space-y-4'>
          <Card>
            <CardHeader className='flex flex-wrap items-center justify-between gap-3 sm:flex-row'>
              <CardTitle>Leave balances</CardTitle>
              {data?.can_request &&
                data.balances.some((row) => row.available > 0) && (
                  <Button onClick={() => setRequestOpen(true)}>
                    <Plus aria-hidden /> Request leave
                  </Button>
                )}
            </CardHeader>
            <CardContent>
              {own.isPending && <Skeleton className='h-20' />}
              {own.error && (
                <p role='alert' className='text-sm text-destructive'>
                  {own.error.message}{' '}
                  <Button variant='link' onClick={() => void own.refetch()}>
                    Retry
                  </Button>
                </p>
              )}
              {data &&
                (data.balances.length ? (
                  <BalanceTable balances={data.balances} />
                ) : (
                  <p className='text-sm text-muted-foreground'>
                    {data.linked
                      ? 'No leave has been allocated for this year.'
                      : 'Your account needs a linked employee record to request leave.'}
                  </p>
                ))}
            </CardContent>
          </Card>
          {data?.linked && <Requests key={year} year={year} review={false} />}
          {requestOpen && data?.can_request && (
            <RequestForm
              balances={data.balances}
              year={year}
              close={() => setRequestOpen(false)}
            />
          )}
        </TabsContent>
        {session.access.leave_review && (
          <TabsContent value='review'>
            <Requests key={year} year={year} review />
          </TabsContent>
        )}
        {session.access.leave_admin && (
          <TabsContent value='settings'>
            <LeaveSettings key={year} year={year} />
          </TabsContent>
        )}
      </Tabs>
    </Main>
  )
}
