import { useRef, useState } from 'react'
import { Paperclip } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { type FieldDef } from '../api'
import { tr } from '../i18n/translate'
import { fromLocalInput, humanize, toLocalInput } from './format'
import { recordLabel, useEmployeeLookup, useRefLabels } from './hooks'
import { T } from './i18n'
import { Select } from './ui'

export async function uploadFile(
  file: File
): Promise<{ id: string; name: string }> {
  const response = await fetch('/api/files', {
    method: 'POST',
    headers: {
      'Content-Type': file.type || 'application/octet-stream',
      'X-File-Name': encodeURIComponent(file.name),
    },
    body: file,
  })
  const data = await response.json().catch(() => null)
  if (!response.ok) throw new Error(data?.message ?? 'Upload failed')
  return data
}

export const fileUrl = (id: string) => `/api/files/${id}`

function FileControl({
  id,
  value,
  onChange,
  disabled,
}: {
  id: string
  value: string
  onChange: (v: string) => void
  disabled?: boolean
}) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [name, setName] = useState('')
  return (
    <div className='flex items-center gap-2'>
      <input
        ref={input}
        id={id}
        type='file'
        className='sr-only'
        accept='.pdf,.png,.jpg,.jpeg,.docx,.xlsx,.txt,.csv'
        onChange={async (e) => {
          const file = e.target.files?.[0]
          if (!file) return
          setBusy(true)
          try {
            const saved = await uploadFile(file)
            setName(saved.name)
            onChange(saved.id)
          } catch (error) {
            toast.error(
              error instanceof Error ? error.message : tr('Upload failed')
            )
          } finally {
            setBusy(false)
            e.target.value = ''
          }
        }}
      />
      <Button
        type='button'
        variant='outline'
        size='sm'
        disabled={busy || disabled}
        onClick={() => input.current?.click()}
      >
        <Paperclip aria-hidden />{' '}
        {busy
          ? tr('Uploading…')
          : value
            ? tr('Replace file')
            : tr('Choose file')}
      </Button>
      {value && (
        <a
          className='truncate text-sm underline'
          href={fileUrl(value)}
          target='_blank'
          rel='noreferrer'
        >
          {name || tr('Attached file')}
        </a>
      )}
      <span className='text-xs text-muted-foreground'>
        <T>PDF, image, DOCX, XLSX, TXT, CSV · max 5 MB</T>
      </span>
    </div>
  )
}

function RefControl({
  kind,
  ...p
}: {
  kind: string
  id: string
  value: string
  onChange: (v: string) => void
  required: boolean
  disabled?: boolean
  label: string
}) {
  const { items } = useRefLabels(kind)
  return (
    <Select
      id={p.id}
      label={p.label}
      disabled={p.disabled}
      value={p.value}
      onChange={p.onChange}
      placeholder={p.required ? tr('Select…') : tr('None')}
      options={items.map((i) => ({ value: i.id, label: recordLabel(kind, i) }))}
    />
  )
}

export function FieldControl({
  field,
  value,
  onChange,
  disabled,
  labelOverride,
}: {
  field: FieldDef
  value: unknown
  onChange: (value: unknown) => void
  disabled?: boolean
  labelOverride?: (id: string) => string | undefined
}) {
  void labelOverride
  const id = `field-${field.key}`
  const text = value === undefined || value === null ? '' : String(value)
  const employees = useEmployeeLookup()
  switch (field.type) {
    case 'textarea':
      return (
        <Textarea
          id={id}
          value={text}
          disabled={disabled}
          maxLength={8000}
          rows={3}
          onChange={(e) => onChange(e.target.value)}
        />
      )
    case 'number':
    case 'money':
      return (
        <Input
          id={id}
          type='number'
          step={field.type === 'money' ? '0.01' : 'any'}
          value={text}
          disabled={disabled}
          onChange={(e) =>
            onChange(e.target.value === '' ? '' : Number(e.target.value))
          }
        />
      )
    case 'date':
      return (
        <Input
          id={id}
          type='date'
          value={text}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
        />
      )
    case 'datetime':
      return (
        <Input
          id={id}
          type='datetime-local'
          value={toLocalInput(value)}
          disabled={disabled}
          onChange={(e) => onChange(fromLocalInput(e.target.value))}
        />
      )
    case 'email':
      return (
        <Input
          id={id}
          type='email'
          value={text}
          disabled={disabled}
          maxLength={254}
          onChange={(e) => onChange(e.target.value)}
        />
      )
    case 'bool':
      return (
        <Switch
          id={id}
          checked={value === true}
          disabled={disabled}
          onCheckedChange={onChange}
          aria-label={tr(field.label)}
        />
      )
    case 'select':
      return (
        <Select
          id={id}
          label={field.label}
          disabled={disabled}
          value={text}
          onChange={onChange}
          placeholder={field.required ? tr('Select…') : tr('None')}
          options={(field.options ?? [])
            .filter(Boolean)
            .map((o) => ({ value: o, label: humanize(o) }))}
        />
      )
    case 'employee':
      return (
        <Select
          id={id}
          label={field.label}
          disabled={disabled}
          value={text}
          onChange={onChange}
          placeholder={field.required ? tr('Select employee…') : tr('None')}
          options={(employees.data ?? []).map((e) => ({
            value: e.id,
            label: e.name,
          }))}
        />
      )
    case 'file':
      return (
        <FileControl
          id={id}
          value={text}
          onChange={onChange}
          disabled={disabled}
        />
      )
    default:
      if (field.type.startsWith('ref:'))
        return (
          <RefControl
            kind={field.type.slice(4)}
            id={id}
            label={field.label}
            value={text}
            onChange={onChange}
            required={field.required}
            disabled={disabled}
          />
        )
      return (
        <Input
          id={id}
          value={text}
          disabled={disabled}
          maxLength={500}
          onChange={(e) => onChange(e.target.value)}
        />
      )
  }
}
