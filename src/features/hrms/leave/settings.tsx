import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { api, type Employee } from '../api'
import { type LeaveBalance } from './types'

type LeaveType = { id: string; name: string }

export function LeaveSettings({ year }: { year: number }) {
  const client = useQueryClient()
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [employee, setEmployee] = useState<Employee>()
  const [type, setType] = useState('')
  const [saved, setSaved] = useState(false)
  const types = useQuery({
    queryKey: ['leave', 'types'],
    queryFn: () => api<LeaveType[]>('/leave/types'),
  })
  const employees = useQuery({
    queryKey: ['leave', 'allocation-employees', search, page],
    queryFn: () =>
      api<{ items: Employee[]; page_size: number; total: number }>(
        `/employees?${new URLSearchParams({ q: search, page: String(page) })}`
      ),
  })
  const employeeId = employee?.id
  const allocations = useQuery({
    queryKey: ['leave', 'allocations', employeeId, year],
    enabled: Boolean(employeeId),
    queryFn: () =>
      api<LeaveBalance[]>(
        `/leave/allocations?employee_id=${employeeId}&year=${year}`
      ),
  })
  const create = useMutation({
    mutationFn: (name: string) =>
      api<LeaveType>('/leave/types', 'POST', { name }),
    onSuccess: async (created) => {
      setType(created.id)
      await client.invalidateQueries({ queryKey: ['leave', 'types'] })
    },
  })
  const save = useMutation({
    mutationFn: (input: {
      employee_id: string
      type_id: string
      days: number
    }) => api('/leave/allocations', 'POST', { ...input, year }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ['leave'] })
      setSaved(true)
    },
  })
  function addType(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const name = String(new FormData(form).get('name'))
    create.mutate(name, { onSuccess: () => form.reset() })
  }

  return (
    <div className='grid gap-4 lg:grid-cols-2'>
      <Card>
        <CardHeader>
          <CardTitle>Company leave types</CardTitle>
        </CardHeader>
        <CardContent className='space-y-4'>
          <form className='space-y-2' onSubmit={addType}>
            <Label htmlFor='leave-type-name'>Type name</Label>
            <div className='flex flex-wrap gap-2'>
              <Input
                id='leave-type-name'
                name='name'
                maxLength={100}
                required
                className='min-w-40 flex-1'
              />
              <Button disabled={create.isPending}>
                {create.isPending ? 'Adding…' : 'Add leave type'}
              </Button>
            </div>
            {create.error && (
              <p role='alert' className='text-sm text-destructive'>
                {create.error.message}
              </p>
            )}
          </form>
          {types.isPending && <Skeleton className='h-16' />}
          {types.error && (
            <p role='alert' className='text-sm text-destructive'>
              {types.error.message}{' '}
              <Button variant='link' onClick={() => void types.refetch()}>
                Retry
              </Button>
            </p>
          )}
          {types.data?.length === 0 && (
            <p className='text-sm text-muted-foreground'>
              Add a type before allocating days.
            </p>
          )}
          {!!types.data?.length && (
            <ul className='divide-y rounded-md border'>
              {types.data.map((item) => (
                <li key={item.id} className='px-3 py-2 text-sm'>
                  {item.name}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Employee allocations · {year}</CardTitle>
        </CardHeader>
        <CardContent className='space-y-4'>
          <div className='space-y-2'>
            <Label htmlFor='allocation-search'>Find an employee</Label>
            <Input
              id='allocation-search'
              placeholder='Search by name or work email'
              maxLength={120}
              value={search}
              onChange={(event) => {
                setSearch(event.target.value)
                setPage(1)
              }}
            />
            {employees.isPending && <Skeleton className='h-10' />}
            {employees.error && (
              <p role='alert' className='text-sm text-destructive'>
                {employees.error.message}{' '}
                <Button variant='link' onClick={() => void employees.refetch()}>
                  Retry
                </Button>
              </p>
            )}
            {employees.data?.items.length === 0 && (
              <p className='text-sm text-muted-foreground'>
                No matching employees.
              </p>
            )}
            {!!employees.data?.items.length && (
              <select
                aria-label='Employee to allocate leave to'
                className='h-9 w-full rounded-md border border-input bg-background px-2 text-sm'
                value={
                  employees.data.items.some((item) => item.id === employeeId)
                    ? employeeId
                    : ''
                }
                onChange={(event) => {
                  setEmployee(
                    employees.data.items.find(
                      (item) => item.id === event.target.value
                    )
                  )
                  setSaved(false)
                  save.reset()
                }}
              >
                <option value=''>Select employee</option>
                {employees.data.items.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.first_name} {item.last_name} · {item.work_email}
                  </option>
                ))}
              </select>
            )}
            {employees.data &&
              (page > 1 ||
                page * employees.data.page_size < employees.data.total) && (
                <div className='flex gap-2'>
                  <Button
                    size='sm'
                    variant='outline'
                    disabled={page === 1}
                    onClick={() => setPage(page - 1)}
                  >
                    Previous
                  </Button>
                  <Button
                    size='sm'
                    variant='outline'
                    disabled={
                      page * employees.data.page_size >= employees.data.total
                    }
                    onClick={() => setPage(page + 1)}
                  >
                    Next
                  </Button>
                </div>
              )}
          </div>
          {employee && (
            <>
              <p className='text-sm font-medium'>
                Allocating to {employee.first_name} {employee.last_name}
              </p>
              {allocations.isPending && <Skeleton className='h-10' />}
              {allocations.error && (
                <p role='alert' className='text-sm text-destructive'>
                  {allocations.error.message}
                </p>
              )}
              {!!allocations.data?.length && (
                <ul className='divide-y rounded-md border text-sm'>
                  {allocations.data.map((item) => (
                    <li
                      key={item.type_id}
                      className='flex justify-between gap-2 px-3 py-2'
                    >
                      <span>{item.name}</span>
                      <span>
                        {item.available} of {item.allocated} days available
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {!!types.data?.length && allocations.isSuccess && (
                <form
                  key={`${employee.id}-${type}-${allocations.dataUpdatedAt}`}
                  className='space-y-3'
                  onSubmit={(event) => {
                    event.preventDefault()
                    const form = new FormData(event.currentTarget)
                    setSaved(false)
                    save.mutate({
                      employee_id: employee.id,
                      type_id: type,
                      days: Number(form.get('days')),
                    })
                  }}
                >
                  <div className='space-y-2'>
                    <Label htmlFor='allocation-type'>Leave type</Label>
                    <select
                      id='allocation-type'
                      className='h-9 w-full rounded-md border border-input bg-background px-2 text-sm'
                      required
                      value={type}
                      onChange={(event) => {
                        setType(event.target.value)
                        setSaved(false)
                        save.reset()
                      }}
                    >
                      <option value=''>Select a leave type</option>
                      {types.data.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className='space-y-2'>
                    <Label htmlFor='allocation-days'>Total calendar days</Label>
                    <Input
                      id='allocation-days'
                      name='days'
                      type='number'
                      min={0}
                      max={366}
                      required
                      defaultValue={
                        allocations.data.find((item) => item.type_id === type)
                          ?.allocated
                      }
                    />
                  </div>
                  <Button disabled={!type || save.isPending}>
                    {save.isPending ? 'Saving…' : 'Save allocation'}
                  </Button>
                  {saved && (
                    <p role='status' className='text-sm'>
                      Allocation saved.
                    </p>
                  )}
                  {save.error && (
                    <p role='alert' className='text-sm text-destructive'>
                      {save.error.message}
                    </p>
                  )}
                </form>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
