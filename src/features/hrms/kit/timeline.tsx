import { CircleDot } from 'lucide-react'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { type RecordItem } from '../api'
import { formatDateTime } from './format'
import { T } from './i18n'
import { StatusBadge } from './ui'

/** Approval and status history for a record. */
export function ApprovalTimeline({ record }: { record: RecordItem }) {
  const entries = [
    {
      at: record.created_at,
      by: null as string | null,
      to: 'created',
      note: null as string | null,
      label: undefined as string | undefined,
    },
    ...record.history,
  ]
  return (
    <ol className='space-y-4 border-s ps-4'>
      {entries.map((e, i) => (
        <li key={i} className='relative'>
          <CircleDot
            className='absolute -start-[1.4rem] top-0.5 size-3 bg-background text-muted-foreground'
            aria-hidden
          />
          <div className='flex flex-wrap items-center gap-2 text-sm'>
            {e.to === 'created' ? (
              <span className='font-medium'>
                <T>Created</T>
              </span>
            ) : (
              <StatusBadge status={e.to} />
            )}
            {e.label && (
              <span className='text-muted-foreground'>{e.label}</span>
            )}
          </div>
          <p className='text-xs text-muted-foreground'>
            {formatDateTime(e.at)}
            {e.by && ` · ${e.by}`}
          </p>
          {e.note && (
            <p className='mt-1 rounded bg-muted px-2 py-1 text-sm'>{e.note}</p>
          )}
        </li>
      ))}
    </ol>
  )
}

export function HistorySheet({
  record,
  onClose,
}: {
  record: RecordItem | null
  onClose: () => void
}) {
  return (
    <Sheet open={!!record} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className='overflow-y-auto'>
        <SheetHeader>
          <SheetTitle>
            <T>Approval history</T>
          </SheetTitle>
          <SheetDescription>
            <T>Every status change, with who made it and why.</T>
          </SheetDescription>
        </SheetHeader>
        <div className='p-4'>
          {record && <ApprovalTimeline record={record} />}
        </div>
      </SheetContent>
    </Sheet>
  )
}
