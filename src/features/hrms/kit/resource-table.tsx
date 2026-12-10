import { useMemo, useState, type ReactNode } from 'react'
import { BY_KIND } from '@shared/resources.mjs'
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Download,
  History,
  MoreHorizontal,
  Paperclip,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { api, type FieldDef, type RecordAction, type RecordItem } from '../api'
import { low, tr, trf } from '../i18n/translate'
import { fileUrl } from './field'
import { displayValue, downloadBlob, humanize, toCsv } from './format'
import {
  useDeleteRecord,
  useEmployeeLookup,
  useRecords,
  useRefLabels,
  useTransition,
} from './hooks'
import { T } from './i18n'
import { RecordDialog } from './record-form'
import { useCan, useSession } from './session'
import { HistorySheet } from './timeline'
import { TransitionDialog } from './transition-dialog'
import { EmptyState, ErrorState, Select, StatusBadge } from './ui'

function RefCell({ kind, id }: { kind: string; id: unknown }) {
  const { map } = useRefLabels(kind)
  return <>{typeof id === 'string' ? (map.get(id) ?? '…') : '—'}</>
}
function EmployeeCell({ id }: { id: unknown }) {
  const employees = useEmployeeLookup()
  const name = employees.data?.find((e) => e.id === id)?.name
  return <>{typeof id === 'string' ? (name ?? '…') : '—'}</>
}

export function Cell({
  field,
  item,
  currency,
}: {
  field: FieldDef
  item: RecordItem
  currency: string
}) {
  const value = item.data[field.key]
  if (field.type === 'employee') return <EmployeeCell id={value} />
  if (field.type.startsWith('ref:'))
    return <RefCell kind={field.type.slice(4)} id={value} />
  if (field.type === 'file')
    return value ? (
      <a
        href={fileUrl(String(value))}
        target='_blank'
        rel='noreferrer'
        className='inline-flex items-center gap-1 underline'
      >
        <Paperclip className='size-3' aria-hidden /> <T>Open</T>
      </a>
    ) : (
      <>—</>
    )
  if (field.type === 'textarea')
    return (
      <span className='line-clamp-2 max-w-64'>
        {displayValue(field, item, currency)}
      </span>
    )
  return <>{displayValue(field, item, currency)}</>
}

export type ResourceTableProps = {
  kind: string
  ownerId?: string
  title?: string
  description?: string
  defaults?: Record<string, unknown>
  readOnly?: boolean
  pageSize?: number
  initialStatus?: string
  /** Extra toolbar content (right side). */
  toolbar?: ReactNode
  createLabel?: string
  /** Override the actions shown for a row; return null to use defaults. */
  rowExtra?: (item: RecordItem) => ReactNode
}

export function ResourceTable({
  kind,
  ownerId,
  title,
  description,
  defaults,
  readOnly,
  pageSize = 15,
  initialStatus = '',
  toolbar,
  createLabel,
  rowExtra,
}: ResourceTableProps) {
  const resource = BY_KIND[kind]
  const session = useSession()
  const can = useCan(kind)
  const [page, setPage] = useState(1)
  const [q, setQ] = useState('')
  const [status, setStatus] = useState(initialStatus)
  const [filters, setFilters] = useState<Record<string, string>>({})
  const [sort, setSort] = useState<{ key: string; dir: 'asc' | 'desc' }>({
    key: 'created_at',
    dir: 'desc',
  })
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [editor, setEditor] = useState<RecordItem | null | undefined>(undefined)
  const [history, setHistory] = useState<RecordItem | null>(null)
  const [pending, setPending] = useState<{
    item: RecordItem
    action: RecordAction
  } | null>(null)
  const [removing, setRemoving] = useState<RecordItem | null>(null)
  const del = useDeleteRecord(kind)
  const move = useTransition(kind)
  const direct = (a: RecordAction) =>
    !a.note &&
    kind !== 'payroll_period' &&
    !['approved', 'rejected', 'cancelled'].includes(a.to)

  const columns = useMemo(
    () =>
      resource.fields.filter(
        (f) =>
          f.list && !(ownerId && f.type === 'employee' && f.key === 'employee')
      ),
    [resource, ownerId]
  )
  const params = {
    page,
    page_size: pageSize,
    q,
    status,
    owner: ownerId,
    sort: sort.key,
    dir: sort.dir,
    filters,
  }
  const query = useRecords(kind, params)
  const items = useMemo(() => query.data?.items ?? [], [query.data])
  const total = query.data?.total ?? 0
  const lastPage = Math.max(1, Math.ceil(total / pageSize))
  const filterFields = resource.fields.filter(
    (f) => f.filter && f.type === 'select'
  )

  const common = useMemo(() => {
    if (!selected.size) return []
    const chosen = items.filter((i) => selected.has(i.id))
    const first = chosen[0]?.actions ?? []
    return first.filter(
      (a) =>
        !a.note && chosen.every((c) => c.actions.some((x) => x.to === a.to))
    )
  }, [items, selected])

  function toggleSort(key: string) {
    setSort((s) =>
      s.key === key
        ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' }
        : { key, dir: 'asc' }
    )
    setPage(1)
  }

  async function exportCsv() {
    try {
      const all = await api<{ items: RecordItem[] }>(
        `/records/${kind}?page_size=500&${new URLSearchParams({ q, ...(status ? { status } : {}), ...(ownerId ? { owner: ownerId } : {}) })}`
      )
      const rows = all.items.map((i) => [
        i.owner_name ?? '',
        ...columns.map((c) =>
          c.type === 'employee' || c.type.startsWith('ref:')
            ? String(i.data[c.key] ?? '')
            : displayValue(c, i, session.currency)
        ),
        i.status ?? '',
      ])
      downloadBlob(
        `${kind}.csv`,
        'text/csv',
        toCsv(
          [tr('Employee'), ...columns.map((c) => tr(c.label)), tr('Status')],
          rows
        )
      )
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tr('Export failed'))
    }
  }

  async function bulk(action: RecordAction) {
    const ids = [...selected]
    const results = await Promise.allSettled(
      ids.map((id) =>
        api(`/records/${kind}/${id}/transition`, 'POST', { to: action.to })
      )
    )
    const failed = results.filter((r) => r.status === 'rejected').length
    toast[failed ? 'warning' : 'success'](
      failed
        ? `${ids.length - failed} updated, ${failed} failed`
        : `${ids.length} updated`
    )
    setSelected(new Set())
    void query.refetch()
  }

  const ownerColumn =
    !ownerId &&
    resource.fields.some((f) => f.key === 'employee') &&
    !columns.some((c) => c.key === 'employee')
  const bulkEnabled = !readOnly && resource.actions.length > 0
  const colSpan = columns.length + 3 + (ownerColumn ? 1 : 0)

  return (
    <div className='space-y-3'>
      {(title || can.create) && (
        <div className='flex flex-wrap items-center justify-between gap-2'>
          <div>
            {title && <h2 className='text-lg font-semibold'>{tr(title)}</h2>}
            {description && (
              <p className='text-sm text-muted-foreground'>{tr(description)}</p>
            )}
          </div>
          <div className='flex flex-wrap gap-2'>
            {toolbar}
            {!readOnly && can.create && (
              <Button size='sm' onClick={() => setEditor(null)}>
                <Plus aria-hidden />{' '}
                {createLabel
                  ? tr(createLabel)
                  : trf('New {name}', { name: low(resource.label) })}
              </Button>
            )}
          </div>
        </div>
      )}
      <div className='flex flex-wrap items-center gap-2'>
        <div className='relative'>
          <Search
            className='absolute start-2.5 top-2.5 size-4 text-muted-foreground'
            aria-hidden
          />
          <Input
            aria-label={trf('Search {name}', { name: low(resource.plural) })}
            className='w-56 ps-8'
            placeholder={tr('Search…')}
            value={q}
            maxLength={120}
            onChange={(e) => {
              setQ(e.target.value)
              setPage(1)
            }}
          />
        </div>
        {resource.statuses.length > 0 && (
          <Select
            label={tr('Filter by status')}
            className='w-auto'
            value={status}
            placeholder={tr('All statuses')}
            onChange={(v) => {
              setStatus(v)
              setPage(1)
            }}
            options={resource.statuses.map((s: string) => ({
              value: s,
              label: humanize(s),
            }))}
          />
        )}
        {filterFields.slice(0, 2).map((f) => (
          <Select
            key={f.key}
            label={trf('Filter by {name}', { name: low(f.label) })}
            className='w-auto'
            value={filters[f.key] ?? ''}
            placeholder={trf('All {name}', { name: low(f.label) })}
            onChange={(v) => {
              setFilters((c) => ({ ...c, [f.key]: v }))
              setPage(1)
            }}
            options={(f.options ?? [])
              .filter(Boolean)
              .map((o) => ({ value: o, label: humanize(o) }))}
          />
        ))}
        <Button variant='outline' size='sm' onClick={() => void exportCsv()}>
          <Download aria-hidden /> <T>CSV</T>
        </Button>
        {selected.size > 0 && (
          <div className='ms-auto flex items-center gap-2 text-sm'>
            <span>{trf('{n} selected', { n: selected.size })}</span>
            {common.map((a) => (
              <Button
                key={a.to}
                size='sm'
                variant='secondary'
                onClick={() => void bulk(a)}
              >
                {tr(a.label)}
              </Button>
            ))}
            <Button
              size='sm'
              variant='ghost'
              onClick={() => setSelected(new Set())}
            >
              <T>Clear</T>
            </Button>
          </div>
        )}
      </div>

      {query.isError && (
        <ErrorState error={query.error} retry={() => void query.refetch()} />
      )}
      {query.isPending && <Skeleton className='h-40 w-full' />}
      {query.data && (
        <div className='rounded-md border'>
          <Table>
            <TableHeader>
              <TableRow>
                {bulkEnabled && (
                  <TableHead className='w-8'>
                    <Checkbox
                      aria-label={tr('Select all rows')}
                      checked={
                        items.length > 0 &&
                        items.every((i) => selected.has(i.id))
                      }
                      onCheckedChange={(v) =>
                        setSelected(
                          v ? new Set(items.map((i) => i.id)) : new Set()
                        )
                      }
                    />
                  </TableHead>
                )}
                {ownerColumn && (
                  <TableHead>
                    <T>Employee</T>
                  </TableHead>
                )}
                {columns.map((c) => (
                  <TableHead
                    key={c.key}
                    aria-sort={
                      sort.key === c.key
                        ? sort.dir === 'asc'
                          ? 'ascending'
                          : 'descending'
                        : 'none'
                    }
                  >
                    <button
                      type='button'
                      className='inline-flex items-center gap-1 font-medium'
                      onClick={() => toggleSort(c.key)}
                    >
                      {tr(c.label)}
                      {sort.key === c.key ? (
                        sort.dir === 'asc' ? (
                          <ArrowUp className='size-3' />
                        ) : (
                          <ArrowDown className='size-3' />
                        )
                      ) : (
                        <ArrowUpDown className='size-3 opacity-40' />
                      )}
                    </button>
                  </TableHead>
                ))}
                {resource.statuses.length > 0 && (
                  <TableHead>
                    <T>Status</T>
                  </TableHead>
                )}
                <TableHead className='w-10'>
                  <span className='sr-only'>
                    <T>Actions</T>
                  </span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.length === 0 && (
                <TableRow>
                  <TableCell
                    colSpan={colSpan + (bulkEnabled ? 1 : 0)}
                    className='p-4'
                  >
                    <EmptyState
                      title={trf('No {name} found', {
                        name: low(resource.plural),
                      })}
                      description={
                        q || status
                          ? tr('Try a different search or filter.')
                          : can.create && !readOnly
                            ? trf('Create the first {name} to get started.', {
                                name: low(resource.label),
                              })
                            : undefined
                      }
                      action={
                        !q && !status && can.create && !readOnly ? (
                          <Button size='sm' onClick={() => setEditor(null)}>
                            <Plus aria-hidden />{' '}
                            {trf('New {name}', { name: low(resource.label) })}
                          </Button>
                        ) : undefined
                      }
                    />
                  </TableCell>
                </TableRow>
              )}
              {items.map((item) => (
                <TableRow
                  key={item.id}
                  data-state={selected.has(item.id) ? 'selected' : undefined}
                >
                  {bulkEnabled && (
                    <TableCell>
                      <Checkbox
                        aria-label={tr('Select row')}
                        checked={selected.has(item.id)}
                        onCheckedChange={(v) =>
                          setSelected((s) => {
                            const n = new Set(s)
                            if (v) n.add(item.id)
                            else n.delete(item.id)
                            return n
                          })
                        }
                      />
                    </TableCell>
                  )}
                  {ownerColumn && (
                    <TableCell className='whitespace-nowrap'>
                      {item.owner_name ?? '—'}
                    </TableCell>
                  )}
                  {columns.map((c, i) => (
                    <TableCell
                      key={c.key}
                      className={i === 0 ? 'font-medium' : undefined}
                    >
                      <Cell field={c} item={item} currency={session.currency} />
                    </TableCell>
                  ))}
                  {resource.statuses.length > 0 && (
                    <TableCell>
                      <StatusBadge status={item.status} />
                    </TableCell>
                  )}
                  <TableCell>
                    <div className='flex items-center justify-end gap-1'>
                      {rowExtra?.(item)}
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant='ghost'
                            size='icon'
                            className='size-8'
                            aria-label={tr('Row actions')}
                          >
                            <MoreHorizontal aria-hidden />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align='end'>
                          {item.actions.map((a) => (
                            <DropdownMenuItem
                              key={a.to}
                              onClick={() =>
                                direct(a)
                                  ? move.mutate(
                                      { id: item.id, to: a.to },
                                      {
                                        onSuccess: () =>
                                          toast.success(
                                            trf('{name} done', {
                                              name: tr(a.label),
                                            })
                                          ),
                                      }
                                    )
                                  : setPending({ item, action: a })
                              }
                            >
                              {tr(a.label)}
                            </DropdownMenuItem>
                          ))}
                          {item.actions.length > 0 && <DropdownMenuSeparator />}
                          {item.can_edit && !readOnly && (
                            <DropdownMenuItem onClick={() => setEditor(item)}>
                              <Pencil aria-hidden /> <T>Edit</T>
                            </DropdownMenuItem>
                          )}
                          {resource.statuses.length > 0 && (
                            <DropdownMenuItem onClick={() => setHistory(item)}>
                              <History aria-hidden /> <T>History</T>
                            </DropdownMenuItem>
                          )}
                          {item.can_edit && !readOnly && (
                            <DropdownMenuItem
                              className='text-destructive'
                              onClick={() => setRemoving(item)}
                            >
                              <Trash2 aria-hidden /> <T>Delete</T>
                            </DropdownMenuItem>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <div className='flex flex-wrap items-center justify-between gap-2 text-sm'>
        <p className='text-muted-foreground'>
          {total} {total === 1 ? low(resource.label) : low(resource.plural)}
        </p>
        <div className='flex items-center gap-2'>
          <Button
            variant='outline'
            size='sm'
            disabled={page === 1}
            onClick={() => setPage(page - 1)}
          >
            <T>Previous</T>
          </Button>
          <span>
            <T>Page</T> {page} <T>of</T> {lastPage}
          </span>
          <Button
            variant='outline'
            size='sm'
            disabled={page >= lastPage}
            onClick={() => setPage(page + 1)}
          >
            <T>Next</T>
          </Button>
        </div>
      </div>

      {editor !== undefined && (
        <RecordDialog
          kind={kind}
          record={editor}
          defaults={{
            ...(ownerId && resource.fields.some((f) => f.key === 'employee')
              ? { employee: ownerId }
              : {}),
            ...defaults,
          }}
          close={() => setEditor(undefined)}
        />
      )}
      {pending && (
        <TransitionDialog
          kind={kind}
          record={pending.item}
          action={pending.action}
          close={() => setPending(null)}
        />
      )}
      <HistorySheet record={history} onClose={() => setHistory(null)} />
      <ConfirmDialog
        open={!!removing}
        handleConfirm={() =>
          removing &&
          del.mutate(removing.id, { onSuccess: () => setRemoving(null) })
        }
        onOpenChange={(o) => !o && setRemoving(null)}
        title={trf('Delete this {name}?', { name: low(resource.label) })}
        desc={tr(
          'This cannot be undone. The deletion is recorded in the audit log.'
        )}
        destructive
        isLoading={del.isPending}
        confirmText={tr('Delete')}
      />
    </div>
  )
}
