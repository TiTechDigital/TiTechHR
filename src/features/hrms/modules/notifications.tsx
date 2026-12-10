import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { Bell, CheckCheck } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Main } from '@/components/layout/main'
import { api } from '../api'
import { tr } from '../i18n/translate'
import { formatDateTime } from '../kit/format'
import { T } from '../kit/i18n'
import { EmptyState, ErrorState, PageHeader } from '../kit/ui'

type Notice = {
  id: string
  title: string
  body: string
  link: string | null
  category: string
  read_at: string | null
  created_at: string
}
type Inbox = { items: Notice[]; unread: number }

export function useInbox() {
  return useQuery({
    queryKey: ['hrms', 'notifications'],
    queryFn: () => api<Inbox>('/notifications'),
    refetchInterval: 60_000,
  })
}

export function BellLink() {
  const inbox = useInbox()
  const unread = inbox.data?.unread ?? 0
  return (
    <Button variant='ghost' size='icon' className='relative' asChild>
      <Link
        to='/notifications'
        aria-label={
          unread ? `Notifications, ${unread} unread` : tr('Notifications')
        }
      >
        <Bell aria-hidden />
        {unread > 0 && (
          <Badge className='absolute -end-1 -top-1 h-4 min-w-4 justify-center px-1 text-[10px]'>
            {unread > 9 ? '9+' : unread}
          </Badge>
        )}
      </Link>
    </Button>
  )
}

export function NotificationsPage() {
  const inbox = useInbox()
  const client = useQueryClient()
  const navigate = useNavigate()
  const read = useMutation({
    mutationFn: (id?: string) =>
      api('/notifications/read', 'POST', id ? { id } : {}),
    onSuccess: () =>
      client.invalidateQueries({ queryKey: ['hrms', 'notifications'] }),
  })
  return (
    <Main id='content' className='space-y-5'>
      <PageHeader
        title='Notifications'
        description='Approvals, reminders and updates. Email copies are queued for delivery.'
        actions={
          <Button
            variant='outline'
            size='sm'
            disabled={!inbox.data?.unread}
            onClick={() => read.mutate(undefined)}
          >
            <CheckCheck aria-hidden /> <T>Mark all read</T>
          </Button>
        }
      />
      {inbox.isPending && <Skeleton className='h-40 w-full' />}
      {inbox.isError && (
        <ErrorState error={inbox.error} retry={() => void inbox.refetch()} />
      )}
      {inbox.data && inbox.data.items.length === 0 && (
        <EmptyState
          icon={Bell}
          title='You are all caught up'
          description='New approvals and reminders will appear here.'
        />
      )}
      <ul className='divide-y rounded-md border'>
        {inbox.data?.items.map((n) => (
          <li key={n.id}>
            <button
              type='button'
              className='flex w-full items-start gap-3 px-4 py-3 text-start hover:bg-accent/40'
              onClick={() => {
                if (!n.read_at) read.mutate(n.id)
                if (n.link) void navigate({ to: n.link })
              }}
            >
              <span
                className={`mt-1.5 size-2 shrink-0 rounded-full ${n.read_at ? 'bg-transparent' : 'bg-primary'}`}
                aria-label={n.read_at ? tr('Read') : tr('Unread')}
              />
              <span className='min-w-0 flex-1'>
                <span className='block font-medium'>{n.title}</span>
                {n.body && (
                  <span className='block text-sm text-muted-foreground'>
                    {n.body}
                  </span>
                )}
                <span className='block text-xs text-muted-foreground'>
                  {formatDateTime(n.created_at)} · {n.category}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Main>
  )
}
