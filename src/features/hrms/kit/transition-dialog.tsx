import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { type RecordAction, type RecordItem } from '../api'
import { tr } from '../i18n/translate'
import { useTransition } from './hooks'
import { T } from './i18n'

/** Collects a decision note (and payroll acknowledgement) before a status change. */
export function TransitionDialog({
  kind,
  record,
  action,
  close,
}: {
  kind: string
  record: RecordItem
  action: RecordAction
  close: () => void
}) {
  const run = useTransition(kind)
  const [note, setNote] = useState('')
  const [ack, setAck] = useState(false)
  const payroll = kind === 'payroll_period' && action.to === 'approved'
  return (
    <Dialog open onOpenChange={(o) => !o && !run.isPending && close()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{tr(action.label)}</DialogTitle>
          <DialogDescription>
            {action.note
              ? tr('A note is required for this decision.')
              : tr('Add an optional note for the history.')}
          </DialogDescription>
        </DialogHeader>
        <div className='space-y-4'>
          <div className='space-y-2'>
            <Label htmlFor='transition-note'>
              <T>Note</T>
              {action.note && ' *'}
            </Label>
            <Textarea
              id='transition-note'
              value={note}
              maxLength={1000}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
          {payroll && (
            <div className='flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm dark:bg-amber-950/30'>
              <Checkbox
                id='ack'
                checked={ack}
                onCheckedChange={(v) => setAck(v === true)}
              />
              <Label htmlFor='ack' className='leading-snug font-normal'>
                <T>
                  I understand statutory tax and social contributions are not
                  calculated by this run. Payslips will show company-defined
                  components only (pre-statutory).
                </T>
              </Label>
            </div>
          )}
          <div className='flex justify-end gap-2'>
            <Button variant='outline' onClick={close} disabled={run.isPending}>
              <T>Cancel</T>
            </Button>
            <Button
              disabled={
                run.isPending ||
                (action.note && !note.trim()) ||
                (payroll && !ack)
              }
              variant={
                ['rejected', 'cancelled', 'failed'].includes(action.to)
                  ? 'destructive'
                  : 'default'
              }
              onClick={() =>
                run.mutate(
                  {
                    id: record.id,
                    to: action.to,
                    note,
                    acknowledge: payroll ? ack : undefined,
                  },
                  { onSuccess: close }
                )
              }
            >
              {run.isPending ? tr('Working…') : tr(action.label)}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
