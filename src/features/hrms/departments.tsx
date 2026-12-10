import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { Main } from '@/components/layout/main'
import { api, type Department, type Session } from './api'

export function DepartmentDirectory({ session }: { session: Session }) {
  return (
    <Main id='content' className='space-y-5'>
      <div>
        <h1 className='text-3xl font-semibold tracking-tight'>Departments</h1>
        <p className='mt-1 text-sm text-muted-foreground'>
          Organizational units at {session.company_name}.
        </p>
      </div>
      <DepartmentsPanel session={session} />
    </Main>
  )
}

export function DepartmentsPanel({ session }: { session: Session }) {
  const queryClient = useQueryClient()
  const [name, setName] = useState('')
  const departments = useQuery({
    queryKey: ['hrms', 'departments'],
    queryFn: () => api<Department[]>('/departments'),
  })
  const add = useMutation({
    mutationFn: (value: string) => api('/departments', 'POST', { name: value }),
    onSuccess: async () => {
      setName('')
      await queryClient.invalidateQueries({ queryKey: ['hrms', 'departments'] })
    },
  })
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    add.mutate(name)
  }
  return (
    <Card className='max-w-2xl'>
      <CardHeader>
        <CardTitle>Company departments</CardTitle>
      </CardHeader>
      <CardContent className='space-y-4'>
        {session.access.department_write && (
          <form onSubmit={submit} className='space-y-2'>
            <Label htmlFor='department-name'>Department name</Label>
            <div className='flex max-w-md gap-2'>
              <Input
                id='department-name'
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={120}
                required
              />
              <Button disabled={add.isPending || name.trim().length === 0}>
                {add.isPending ? 'Adding…' : 'Add department'}
              </Button>
            </div>
            {add.isError && (
              <p role='alert' className='text-sm text-destructive'>
                {add.error.message}
              </p>
            )}
          </form>
        )}
        {departments.isPending && <Skeleton className='h-16 w-full' />}
        {departments.isError && (
          <p role='alert' className='text-sm text-destructive'>
            {departments.error.message}{' '}
            <Button variant='link' onClick={() => void departments.refetch()}>
              Retry
            </Button>
          </p>
        )}
        {departments.data?.length === 0 && (
          <p className='text-sm text-muted-foreground'>
            No departments have been added.
          </p>
        )}
        {!!departments.data?.length && (
          <ul className='divide-y rounded-md border'>
            {departments.data.map((department) => (
              <li key={department.id} className='px-3 py-2 text-sm'>
                {department.name}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
