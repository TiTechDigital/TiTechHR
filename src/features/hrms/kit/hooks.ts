import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { BY_KIND } from '@shared/resources.mjs'
import { toast } from 'sonner'
import { api, type EmployeeRef, type RecordItem, type RecordPage } from '../api'

export type ListParams = {
  page?: number
  page_size?: number
  q?: string
  status?: string
  owner?: string
  sort?: string
  dir?: 'asc' | 'desc'
  filters?: Record<string, string>
}

export function listQuery(params: ListParams) {
  const p = new URLSearchParams()
  if (params.page) p.set('page', String(params.page))
  if (params.page_size) p.set('page_size', String(params.page_size))
  if (params.q) p.set('q', params.q)
  if (params.status) p.set('status', params.status)
  if (params.owner) p.set('owner', params.owner)
  if (params.sort) p.set('sort', params.sort)
  if (params.dir) p.set('dir', params.dir)
  for (const [k, v] of Object.entries(params.filters ?? {}))
    if (v) p.set(`f_${k}`, v)
  return p.toString()
}

export function useRecords(
  kind: string,
  params: ListParams = {},
  enabled = true
) {
  return useQuery({
    queryKey: ['hrms', 'records', kind, params],
    queryFn: () => api<RecordPage>(`/records/${kind}?${listQuery(params)}`),
    placeholderData: keepPreviousData,
    enabled,
  })
}

export function useEmployeeLookup() {
  return useQuery({
    queryKey: ['hrms', 'lookup', 'employees'],
    queryFn: () => api<EmployeeRef[]>('/lookup/employees'),
    staleTime: 60_000,
  })
}

export function recordLabel(kind: string, item: RecordItem) {
  const field = BY_KIND[kind]?.labelField
  const value = field ? item.data[field] : undefined
  return typeof value === 'string' && value ? value : item.id.slice(0, 8)
}

/** id → label map for a record kind (used by ref fields and tables). */
export function useRefLabels(kind: string | undefined, enabled = true) {
  const query = useRecords(
    kind ?? 'team',
    { page_size: 500, sort: 'created_at' },
    !!kind && enabled
  )
  const map = new Map<string, string>()
  for (const item of query.data?.items ?? [])
    map.set(item.id, kind ? recordLabel(kind, item) : '')
  return { map, items: query.data?.items ?? [], isPending: query.isPending }
}

export function useInvalidate() {
  const client = useQueryClient()
  return () => client.invalidateQueries({ queryKey: ['hrms'] })
}

export function useSaveRecord(kind: string) {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: ({
      id,
      data,
      revision,
    }: {
      id?: string
      data: Record<string, unknown>
      revision?: number
    }) =>
      id
        ? api(`/records/${kind}/${id}`, 'PATCH', { ...data, revision })
        : api(`/records/${kind}`, 'POST', data),
    onSuccess: () => invalidate(),
  })
}

export function useTransition(kind: string) {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: ({
      id,
      to,
      note,
      acknowledge,
    }: {
      id: string
      to: string
      note?: string
      acknowledge?: boolean
    }) =>
      api(`/records/${kind}/${id}/transition`, 'POST', {
        to,
        note: note || undefined,
        acknowledge,
      }),
    onSuccess: () => invalidate(),
    onError: (e: Error) => toast.error(e.message),
  })
}

export function useDeleteRecord(kind: string) {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: (id: string) => api(`/records/${kind}/${id}`, 'DELETE'),
    onSuccess: () => invalidate(),
    onError: (e: Error) => toast.error(e.message),
  })
}

export function useAction<T = unknown>(name: string, success?: string) {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: (body: Record<string, unknown> = {}) =>
      api<T>(`/actions/${name}`, 'POST', body),
    onSuccess: () => {
      if (success) toast.success(success)
      return invalidate()
    },
    onError: (e: Error) => toast.error(e.message),
  })
}
