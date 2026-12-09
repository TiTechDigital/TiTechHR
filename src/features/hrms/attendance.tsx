import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Clock3 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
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
import { api, type Session } from './api'

type Entry = {
  id: string
  first_name: string
  last_name: string
  started_at: string
  ended_at: string | null
}
type Attendance = {
  items: Entry[]
  has_next: boolean
  linked?: boolean
  can_start?: boolean
  open_entry?: Pick<Entry, 'id' | 'started_at'> | null
}

function formatDuration(entry: Entry) {
  if (!entry.ended_at) return '—'
  const minutes = Math.floor(
    (Date.parse(entry.ended_at) - Date.parse(entry.started_at)) / 60000
  )
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`
}

function AttendanceEntries({
  team,
  timeZone,
}: {
  team: boolean
  timeZone: string
}) {
  const [page, setPage] = useState(1)
  const [range, setRange] = useState({ from: '', through: '' })
  const client = useQueryClient()
  const path = team ? 'team' : 'entries'
  const query = useQuery({
    queryKey: ['attendance', path, page, range],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page) })
      if (range.from) params.set('from', range.from)
      if (range.through) params.set('through', range.through)
      return api<Attendance>(`/attendance/${path}?${params}`)
    },
  })
  const clock = useMutation({
    mutationFn: (id: string | null) =>
      id
        ? api('/attendance/clock-out', 'POST', { entry_id: id })
        : api('/attendance/clock-in', 'POST', {}),
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ['attendance'] }),
        client.invalidateQueries({ queryKey: ['hrms', 'dashboard'] }),
      ])
    },
  })
  function filter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    setRange({
      from: String(values.get('from')),
      through: String(values.get('through')),
    })
    setPage(1)
  }
  const formatter = new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone,
  })
  const active = query.data?.open_entry
  return (
    <div className='space-y-4'>
      {!team && query.data && (
        <Card>
          <CardHeader>
            <CardTitle>Time clock</CardTitle>
          </CardHeader>
          <CardContent className='space-y-3'>
            <p className='text-sm text-muted-foreground'>
              {active
                ? `Clocked in at ${formatter.format(new Date(active.started_at))}.`
                : query.data.can_start
                  ? 'You are clocked out.'
                  : 'An active, linked employee record is required to clock in.'}
            </p>
            {(active || query.data.can_start) && (
              <Button
                onClick={() => clock.mutate(active?.id ?? null)}
                disabled={clock.isPending}
              >
                <Clock3 aria-hidden />
                {clock.isPending
                  ? 'Saving…'
                  : active
                    ? 'Clock out'
                    : 'Clock in'}
              </Button>
            )}
            {clock.error && (
              <p role='alert' className='text-sm text-destructive'>
                {clock.error.message}{' '}
                <Button variant='link' onClick={() => void query.refetch()}>
                  Refresh
                </Button>
              </p>
            )}
          </CardContent>
        </Card>
      )}
      <Card>
        <CardHeader>
          <CardTitle>{team ? 'Team entries' : 'My time entries'}</CardTitle>
        </CardHeader>
        <CardContent className='space-y-4'>
          <form onSubmit={filter} className='flex flex-wrap items-end gap-3'>
            <div className='space-y-2'>
              <Label htmlFor={`${path}-from`}>From</Label>
              <Input id={`${path}-from`} name='from' type='date' />
            </div>
            <div className='space-y-2'>
              <Label htmlFor={`${path}-through`}>Through</Label>
              <Input id={`${path}-through`} name='through' type='date' />
            </div>
            <Button variant='outline'>Apply dates</Button>
          </form>
          {query.isPending && <Skeleton className='h-20' />}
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
              No clock entries in this view.
            </p>
          )}
          {!!query.data?.items.length && (
            <Table>
              <TableHeader>
                <TableRow>
                  {team && <TableHead>Employee</TableHead>}
                  <TableHead>Clock in</TableHead>
                  <TableHead>Clock out</TableHead>
                  <TableHead>Elapsed time</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {query.data.items.map((entry) => (
                  <TableRow key={entry.id}>
                    {team && (
                      <TableCell>
                        {entry.first_name} {entry.last_name}
                      </TableCell>
                    )}
                    <TableCell>
                      {formatter.format(new Date(entry.started_at))}
                    </TableCell>
                    <TableCell>
                      {entry.ended_at ? (
                        formatter.format(new Date(entry.ended_at))
                      ) : (
                        <Badge variant='outline'>In progress</Badge>
                      )}
                    </TableCell>
                    <TableCell>{formatDuration(entry)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          {(page > 1 || query.data?.has_next) && (
            <div className='flex justify-end gap-2'>
              <Button
                variant='outline'
                size='sm'
                disabled={page === 1}
                onClick={() => setPage(page - 1)}
              >
                Previous
              </Button>
              <Button
                variant='outline'
                size='sm'
                disabled={!query.data?.has_next}
                onClick={() => setPage(page + 1)}
              >
                Next
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

export function AttendancePage({ session }: { session: Session }) {
  return (
    <Main id='content' className='space-y-5'>
      <div>
        <h1 className='flex items-center gap-2 text-3xl font-semibold tracking-tight'>
          <Clock3 className='size-6' aria-hidden /> Attendance
        </h1>
        <p className='mt-1 text-sm text-muted-foreground'>
          Clock in and out and review recorded time in {session.time_zone}.
        </p>
      </div>
      {session.access.attendance_team ? (
        <Tabs defaultValue='mine'>
          <TabsList>
            <TabsTrigger value='mine'>My time</TabsTrigger>
            <TabsTrigger value='team'>Team attendance</TabsTrigger>
          </TabsList>
          <TabsContent value='mine'>
            <AttendanceEntries team={false} timeZone={session.time_zone} />
          </TabsContent>
          <TabsContent value='team'>
            <AttendanceEntries team timeZone={session.time_zone} />
          </TabsContent>
        </Tabs>
      ) : (
        <AttendanceEntries team={false} timeZone={session.time_zone} />
      )}
    </Main>
  )
}
