import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import { ChevronDown, ChevronRight, User } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import { type EmployeeRef } from '../api'
import { tr } from '../i18n/translate'
import { useEmployeeLookup } from '../kit/hooks'
import { T } from '../kit/i18n'
import { EmptyState, ErrorState, StatusBadge } from '../kit/ui'

function Node({
  person,
  children,
  depth,
}: {
  person: EmployeeRef
  children: Map<string | null, EmployeeRef[]>
  depth: number
}) {
  const [open, setOpen] = useState(depth < 2)
  const reports = children.get(person.id) ?? []
  return (
    <li>
      <div className='flex items-center gap-2 rounded-md border bg-card px-3 py-2'>
        {reports.length > 0 ? (
          <button
            type='button'
            aria-expanded={open}
            aria-label={`${open ? tr('Collapse') : tr('Expand')} ${person.name}`}
            onClick={() => setOpen(!open)}
          >
            {open ? (
              <ChevronDown className='size-4' />
            ) : (
              <ChevronRight className='size-4' />
            )}
          </button>
        ) : (
          <User className='size-4 text-muted-foreground' aria-hidden />
        )}
        <div className='min-w-0'>
          <Link
            to='/employees/$employeeId'
            params={{ employeeId: person.id }}
            className='font-medium hover:underline'
          >
            {person.name}
          </Link>
          <p className='truncate text-xs text-muted-foreground'>
            {person.job_title}
            {person.department ? ` · ${person.department}` : ''}
          </p>
        </div>
        {reports.length > 0 && (
          <span className='ms-auto text-xs text-muted-foreground'>
            {reports.length} <T>direct</T>
          </span>
        )}
        <StatusBadge
          status={person.status === 'active' ? null : person.status}
        />
      </div>
      {open && reports.length > 0 && (
        <ul className='ms-5 mt-2 space-y-2 border-s ps-4'>
          {reports.map((r) => (
            <Node key={r.id} person={r} children={children} depth={depth + 1} />
          ))}
        </ul>
      )}
    </li>
  )
}

/** Organizational hierarchy built from reporting lines. */
export function OrgChart() {
  const employees = useEmployeeLookup()
  if (employees.isPending) return <Skeleton className='h-40 w-full' />
  if (employees.isError)
    return (
      <ErrorState
        error={employees.error}
        retry={() => void employees.refetch()}
      />
    )
  const people = employees.data.filter((e) => e.status !== 'terminated')
  const ids = new Set(people.map((p) => p.id))
  const children = new Map<string | null, EmployeeRef[]>()
  for (const p of people) {
    const key = p.manager_id && ids.has(p.manager_id) ? p.manager_id : null
    children.set(key, [...(children.get(key) ?? []), p])
  }
  const roots = children.get(null) ?? []
  if (!roots.length)
    return (
      <EmptyState
        title='No reporting lines yet'
        description='Assign a manager on each employee profile to build the hierarchy.'
      />
    )
  return (
    <ul className='space-y-2'>
      {roots.map((r) => (
        <Node key={r.id} person={r} children={children} depth={0} />
      ))}
    </ul>
  )
}
