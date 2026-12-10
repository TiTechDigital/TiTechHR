import { useState, type FormEvent } from 'react'
import { BY_KIND } from '@shared/resources.mjs'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { type RecordItem } from '../api'
import { low, tr, trf } from '../i18n/translate'
import { FieldControl } from './field'
import { useSaveRecord } from './hooks'
import { T } from './i18n'
import { useCan } from './session'

/** Create / edit dialog generated from the shared resource definition. */
export function RecordDialog({
  kind,
  record,
  defaults,
  close,
  title,
}: {
  kind: string
  record?: RecordItem | null
  defaults?: Record<string, unknown>
  close: () => void
  title?: string
}) {
  const resource = BY_KIND[kind]
  const can = useCan(kind)
  const save = useSaveRecord(kind)
  const [values, setValues] = useState<Record<string, unknown>>(() => ({
    ...(defaults ?? {}),
    ...(record?.data ?? {}),
  }))
  const [error, setError] = useState('')
  // People without write rights create records for themselves only.
  const selfOnly = !can.write
  const selfEdit = new Set(resource.selfEdit ?? [])
  const visible = resource.fields.filter(
    (f) =>
      !(selfOnly && f.type === 'employee' && f.key === 'employee') &&
      !(f.key === 'amount' && kind === 'mileage_claim') &&
      !(f.key === 'days' && kind === 'leave_request') &&
      !(f.key === 'total' && kind === 'timesheet') &&
      !(f.sensitive && record && record.data[f.key] === undefined && selfOnly)
  )

  function submit(event: FormEvent) {
    event.preventDefault()
    setError('')
    for (const f of visible) {
      const v = values[f.key]
      if (
        f.required &&
        (v === undefined || v === '' || v === null) &&
        f.type !== 'bool'
      ) {
        setError(trf('{name} is required', { name: tr(f.label) }))
        return
      }
    }
    const data = Object.fromEntries(
      visible
        .map((f) => [f.key, values[f.key] === '' ? undefined : values[f.key]])
        .filter(([, v]) => v !== undefined)
    )
    save.mutate(
      { id: record?.id, data, revision: record?.revision },
      { onSuccess: close, onError: (e) => setError(e.message) }
    )
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !save.isPending) close()
      }}
    >
      <DialogContent className='max-h-[90vh] overflow-y-auto sm:max-w-2xl'>
        <DialogHeader>
          <DialogTitle>
            {title
              ? tr(title)
              : trf(record ? 'Edit {name}' : 'New {name}', {
                  name: low(resource.label),
                })}
          </DialogTitle>
          <DialogDescription>
            {record
              ? tr('Update the details and save your changes.')
              : tr('Fill in the details below. Fields marked * are required.')}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className='space-y-4'>
          <div className='grid gap-4 sm:grid-cols-2'>
            {visible.map((f) => (
              <div
                key={f.key}
                className={
                  f.type === 'textarea' || f.type === 'file'
                    ? 'space-y-2 sm:col-span-2'
                    : 'space-y-2'
                }
              >
                <Label htmlFor={`field-${f.key}`}>
                  {tr(f.label)}
                  {f.required && ' *'}
                </Label>
                <FieldControl
                  field={f}
                  value={values[f.key]}
                  disabled={
                    !!record &&
                    selfOnly &&
                    resource.selfEdit !== undefined &&
                    !selfEdit.has(f.key)
                  }
                  onChange={(v) => setValues((c) => ({ ...c, [f.key]: v }))}
                />
              </div>
            ))}
          </div>
          {error && (
            <p role='alert' className='text-sm text-destructive'>
              {error}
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
            <Button disabled={save.isPending}>
              {save.isPending ? tr('Saving…') : tr('Save')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
