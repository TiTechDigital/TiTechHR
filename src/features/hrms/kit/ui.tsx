import { type ReactNode } from 'react'
import { AlertCircle, Inbox, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { tr } from '../i18n/translate'
import { humanize } from './format'
import { T } from './i18n'

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string
  description?: string
  actions?: ReactNode
}) {
  return (
    <div className='flex flex-wrap items-start justify-between gap-3'>
      <div className='min-w-0'>
        <h1 className='text-3xl font-semibold tracking-tight'>{tr(title)}</h1>
        {description && (
          <p className='mt-1 text-sm text-muted-foreground'>
            {tr(description)}
          </p>
        )}
      </div>
      {actions && (
        <div className='flex flex-wrap items-center gap-2'>{actions}</div>
      )}
    </div>
  )
}

const tone: Record<string, string> = {
  green:
    'border-transparent bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
  amber:
    'border-transparent bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300',
  blue: 'border-transparent bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300',
  red: 'border-transparent bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300',
  gray: 'border-transparent bg-muted text-muted-foreground',
}
const statusTone: Record<string, keyof typeof tone> = {
  approved: 'green',
  active: 'green',
  paid: 'green',
  completed: 'green',
  done: 'green',
  open: 'blue',
  hired: 'green',
  published: 'green',
  verified: 'green',
  available: 'green',
  achieved: 'green',
  reimbursed: 'green',
  sent: 'green',
  assigned: 'blue',
  returned: 'green',
  closed: 'gray',
  submitted: 'amber',
  pending: 'amber',
  requested: 'amber',
  in_review: 'amber',
  calculated: 'blue',
  screening: 'blue',
  interview: 'blue',
  offer: 'amber',
  scheduled: 'blue',
  in_progress: 'blue',
  self_review: 'blue',
  manager_review: 'amber',
  under_review: 'amber',
  queued: 'amber',
  onboarding: 'blue',
  probation: 'amber',
  on_leave: 'blue',
  notice_period: 'amber',
  return_requested: 'amber',
  on_hold: 'amber',
  maintenance: 'amber',
  planned: 'gray',
  applied: 'gray',
  todo: 'gray',
  rejected: 'red',
  failed: 'red',
  missed: 'red',
  terminated: 'red',
  blocked: 'red',
  draft: 'gray',
  cancelled: 'gray',
  archived: 'gray',
  retired: 'gray',
  inactive: 'gray',
}

export function StatusBadge({ status }: { status: string | null | undefined }) {
  if (!status) return null
  return (
    <Badge
      variant='outline'
      className={cn(
        'whitespace-nowrap capitalize',
        tone[statusTone[status] ?? 'gray']
      )}
    >
      {humanize(status)}
    </Badge>
  )
}

export function EmptyState({
  title = 'Nothing here yet',
  description,
  action,
  icon: Icon = Inbox,
}: {
  title?: string
  description?: string
  action?: ReactNode
  icon?: LucideIcon
}) {
  return (
    <div className='flex flex-col items-center gap-2 rounded-md border border-dashed px-4 py-10 text-center'>
      <Icon className='size-8 text-muted-foreground' aria-hidden />
      <p className='font-medium'>{tr(title)}</p>
      {description && (
        <p className='max-w-md text-sm text-muted-foreground'>
          {tr(description)}
        </p>
      )}
      {action}
    </div>
  )
}

export function ErrorState({
  error,
  retry,
}: {
  error: Error
  retry?: () => void
}) {
  return (
    <div
      role='alert'
      className='flex flex-wrap items-center gap-3 rounded-md border border-destructive/40 bg-destructive/5 p-4 text-sm text-destructive'
    >
      <AlertCircle className='size-4 shrink-0' aria-hidden />
      <span className='min-w-0 flex-1 text-foreground'>{error.message}</span>
      {retry && (
        <Button variant='outline' size='sm' onClick={retry}>
          <T>Retry</T>
        </Button>
      )}
    </div>
  )
}

export function StatCard({
  label,
  value,
  icon: Icon,
  hint,
  loading,
}: {
  label: string
  value: ReactNode
  icon?: LucideIcon
  hint?: string
  loading?: boolean
}) {
  return (
    <Card className='h-full justify-between'>
      <CardHeader className='pb-2'>
        <CardTitle className='flex items-start justify-between gap-2 text-sm leading-snug font-medium'>
          {tr(label)}
          {Icon && (
            <Icon
              className='size-4 shrink-0 text-muted-foreground'
              aria-hidden
            />
          )}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {loading ? (
          <Skeleton className='h-9 w-20' />
        ) : (
          <p className='text-3xl font-semibold tabular-nums'>{value}</p>
        )}
        {hint && (
          <p className='mt-1 text-xs text-muted-foreground'>{tr(hint)}</p>
        )}
      </CardContent>
    </Card>
  )
}

export function Section({
  title,
  description,
  actions,
  children,
  className,
}: {
  title: string
  description?: string
  actions?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <Card className={className}>
      <CardHeader className='flex flex-row flex-wrap items-start justify-between gap-3'>
        <div className='min-w-0'>
          <CardTitle>{tr(title)}</CardTitle>
          {description && (
            <p className='mt-1 text-sm text-muted-foreground'>
              {tr(description)}
            </p>
          )}
        </div>
        {actions}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  )
}

export function Select({
  value,
  onChange,
  options,
  placeholder,
  label,
  className,
  disabled,
  id,
}: {
  value: string
  onChange: (value: string) => void
  options: { value: string; label: string }[]
  placeholder?: string
  label: string
  className?: string
  disabled?: boolean
  id?: string
}) {
  return (
    <select
      id={id}
      aria-label={tr(label)}
      disabled={disabled}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={cn(
        'h-9 w-full rounded-md border border-input bg-background px-2 text-sm shadow-xs disabled:opacity-50',
        className
      )}
    >
      {placeholder !== undefined && <option value=''>{tr(placeholder)}</option>}
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {tr(o.label)}
        </option>
      ))}
    </select>
  )
}

export function Progress({
  value,
  className,
  ...rest
}: {
  value: number
  className?: string
  'aria-label'?: string
}) {
  const v = Math.max(0, Math.min(100, value))
  return (
    <div
      role='progressbar'
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(v)}
      aria-label={rest['aria-label']}
      className={cn('w-full overflow-hidden rounded-full bg-muted', className)}
    >
      <div
        className='h-full rounded-full bg-primary transition-all'
        style={{ width: `${v}%` }}
      />
    </div>
  )
}
