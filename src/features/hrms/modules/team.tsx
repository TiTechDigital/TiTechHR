import { Link } from '@tanstack/react-router'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { useEmployeeLookup } from '../kit/hooks'
import { T } from '../kit/i18n'
import { ModuleTabs } from '../kit/module-tabs'
import { useSession } from '../kit/session'
import { EmptyState, StatusBadge } from '../kit/ui'
import { ApprovalsInbox } from './approvals'
import { ReportView } from './reports'

function TeamMembers() {
  const session = useSession()
  const employees = useEmployeeLookup()
  if (employees.isPending) return <Skeleton className='h-32 w-full' />
  const mine = (employees.data ?? []).filter(
    (e) => e.manager_id === session.employee_id
  )
  if (!mine.length)
    return (
      <EmptyState
        title='No direct reports'
        description='People who report to you will be listed here once HR assigns reporting lines.'
      />
    )
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>
            <T>Name</T>
          </TableHead>
          <TableHead>
            <T>Job title</T>
          </TableHead>
          <TableHead>
            <T>Department</T>
          </TableHead>
          <TableHead>
            <T>Status</T>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {mine.map((e) => (
          <TableRow key={e.id}>
            <TableCell>
              <Link
                to='/employees/$employeeId'
                params={{ employeeId: e.id }}
                className='font-medium hover:underline'
              >
                {e.name}
              </Link>
            </TableCell>
            <TableCell>{e.job_title}</TableCell>
            <TableCell>{e.department ?? '—'}</TableCell>
            <TableCell>
              <StatusBadge status={e.status} />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

export function TeamPage() {
  const year = new Date().getFullYear()
  const range = { from: `${year}-01-01`, to: `${year}-12-31` }
  return (
    <ModuleTabs
      title='My team'
      description='Your direct reports, approvals, schedules and reports.'
      tabs={[
        {
          id: 'members',
          label: 'Team',
          content: <TeamMembers />,
          visible: true,
        },
        {
          id: 'approvals',
          label: 'Approvals',
          content: <ApprovalsInbox embedded />,
          visible: true,
        },
        { id: 'leave', label: 'Leave', kind: 'leave_request' },
        { id: 'attendance', label: 'Attendance', kind: 'attendance_entry' },
        { id: 'shifts', label: 'Schedules', kind: 'shift_assignment' },
        { id: 'performance', label: 'Performance', kind: 'review' },
        { id: 'objectives', label: 'Objectives', kind: 'objective' },
        {
          id: 'reports',
          label: 'Reports',
          content: (
            <div className='space-y-6'>
              <ReportView name='attendance' {...range} />
              <ReportView name='absence' {...range} />
            </div>
          ),
          visible: true,
        },
      ]}
    />
  )
}
