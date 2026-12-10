import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { tr } from '../i18n/translate'
import { formatMonth } from './format'
import { T } from './i18n'

export type CalendarEvent = {
  id: string
  /** inclusive YYYY-MM-DD range */
  from: string
  to?: string
  label: string
  tone?: 'blue' | 'green' | 'amber' | 'red' | 'violet' | 'gray'
}
const toneClass: Record<string, string> = {
  blue: 'bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-200',
  green:
    'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200',
  amber: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200',
  red: 'bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200',
  violet:
    'bg-violet-100 text-violet-900 dark:bg-violet-950 dark:text-violet-200',
  gray: 'bg-muted text-foreground',
}
const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** Month grid used for leave, attendance, shifts and holidays. */
export function MonthCalendar({
  events,
  onMonthChange,
  onDayClick,
}: {
  events: CalendarEvent[]
  onMonthChange?: (from: string, to: string) => void
  onDayClick?: (date: string) => void
}) {
  const [cursor, setCursor] = useState(
    () => new Date(new Date().getFullYear(), new Date().getMonth(), 1)
  )
  const days = useMemo(() => {
    const first = new Date(cursor)
    const start = new Date(first)
    start.setDate(1 - ((first.getDay() + 6) % 7))
    return Array.from(
      { length: 42 },
      (_, i) =>
        new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)
    )
  }, [cursor])
  function move(delta: number) {
    const next = new Date(cursor.getFullYear(), cursor.getMonth() + delta, 1)
    setCursor(next)
    onMonthChange?.(
      iso(next),
      iso(new Date(next.getFullYear(), next.getMonth() + 1, 0))
    )
  }
  const todayIso = iso(new Date())
  return (
    <div className='space-y-2'>
      <div className='flex items-center justify-between'>
        <h3 className='font-medium'>{formatMonth(cursor)}</h3>
        <div className='flex gap-1'>
          <Button
            variant='outline'
            size='icon'
            className='size-8'
            aria-label={tr('Previous month')}
            onClick={() => move(-1)}
          >
            <ChevronLeft aria-hidden />
          </Button>
          <Button
            variant='outline'
            size='sm'
            onClick={() => {
              const n = new Date()
              setCursor(new Date(n.getFullYear(), n.getMonth(), 1))
              onMonthChange?.(
                iso(new Date(n.getFullYear(), n.getMonth(), 1)),
                iso(new Date(n.getFullYear(), n.getMonth() + 1, 0))
              )
            }}
          >
            <T>Today</T>
          </Button>
          <Button
            variant='outline'
            size='icon'
            className='size-8'
            aria-label={tr('Next month')}
            onClick={() => move(1)}
          >
            <ChevronRight aria-hidden />
          </Button>
        </div>
      </div>
      <div
        className='grid grid-cols-7 overflow-hidden rounded-md border text-xs'
        role='grid'
        aria-label={tr('Calendar')}
      >
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
          <div
            key={d}
            role='columnheader'
            className='border-b bg-muted/50 px-2 py-1 font-medium'
          >
            {d}
          </div>
        ))}
        {days.map((day) => {
          const key = iso(day)
          const dayEvents = events.filter(
            (e) => e.from <= key && key <= (e.to ?? e.from)
          )
          return (
            <div
              key={key}
              role='gridcell'
              onClick={() => onDayClick?.(key)}
              className={cn(
                'min-h-20 border-s border-b p-1 first:border-s-0',
                day.getMonth() !== cursor.getMonth() &&
                  'bg-muted/30 text-muted-foreground',
                onDayClick && 'cursor-pointer hover:bg-accent/40',
                (day.getDay() + 6) % 7 === 0 && 'border-s-0'
              )}
            >
              <span
                className={cn(
                  'inline-flex size-5 items-center justify-center rounded-full',
                  key === todayIso && 'bg-primary text-primary-foreground'
                )}
              >
                {day.getDate()}
              </span>
              <div className='mt-1 space-y-0.5'>
                {dayEvents.slice(0, 3).map((e) => (
                  <div
                    key={e.id + key}
                    title={e.label}
                    className={cn(
                      'truncate rounded px-1 py-0.5',
                      toneClass[e.tone ?? 'blue']
                    )}
                  >
                    {e.label}
                  </div>
                ))}
                {dayEvents.length > 3 && (
                  <div className='text-muted-foreground'>
                    +{dayEvents.length - 3} <T>more</T>
                  </div>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
