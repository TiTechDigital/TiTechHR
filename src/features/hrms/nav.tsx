import {
  BarChart3,
  Boxes,
  CalendarDays,
  CheckSquare,
  ClipboardList,
  Clock,
  FileText,
  GraduationCap,
  Landmark,
  LayoutDashboard,
  Network,
  Receipt,
  Settings,
  Target,
  UserCircle,
  UserCog,
  UserPlus,
  Users,
  UsersRound,
  Workflow,
} from 'lucide-react'
import { type NavGroup as NavGroupType } from '@/components/layout/types'
import { type Session } from './api'
import { useT } from './kit/i18n'

export function useNavGroups(session: Session): NavGroupType[] {
  const t = useT()
  const can = (kind: string) => !!session.resources[kind]?.read
  const item = (
    title: string,
    url: string,
    icon: React.ElementType,
    show: boolean
  ) => (show ? [{ title, url, icon }] : [])
  const staff = session.role !== 'employee'
  const groups: NavGroupType[] = [
    {
      title: 'Home',
      items: [
        { title: 'Dashboard', url: '/', icon: LayoutDashboard },
        { title: 'Settings', url: '/settings', icon: UserCog },
        ...item('My space', '/me', UserCircle, !!session.employee_id),
        ...item('Approvals', '/approvals', CheckSquare, staff),
        ...item(
          'My team',
          '/team',
          UsersRound,
          session.role === 'department_manager'
        ),
      ],
    },
    {
      title: 'People',
      items: [
        ...item(
          'Employees',
          '/employees',
          Users,
          session.access.employee_read && staff
        ),
        ...item(
          'Organization',
          '/organization',
          Network,
          can('team') || session.access.employee_write
        ),
        ...item('Documents', '/documents', FileText, can('document')),
        ...item('Recruitment', '/recruitment', UserPlus, can('job_opening')),
        ...item(
          'Onboarding & exit',
          '/lifecycle',
          ClipboardList,
          can('checklist_task') && staff
        ),
      ],
    },
    {
      title: 'Time',
      items: [
        ...item('Attendance', '/attendance', Clock, can('attendance_entry')),
        ...item('Leave', '/leave', CalendarDays, can('leave_request')),
      ],
    },
    {
      title: 'Finance',
      items: [
        ...item(
          'Payroll',
          '/payroll',
          Landmark,
          can('payroll_period') || can('compensation')
        ),
        ...item('Expenses', '/expenses', Receipt, can('expense_claim')),
      ],
    },
    {
      title: 'Growth',
      items: [
        ...item(
          'Performance',
          '/performance',
          Target,
          can('review') || can('objective')
        ),
        ...item('Training', '/training', GraduationCap, can('course')),
        ...item('Assets', '/assets', Boxes, can('asset')),
      ],
    },
    {
      title: 'Insights & control',
      items: [
        ...item('Reports', '/reports', BarChart3, staff),
        ...item('Workflow', '/workflow', Workflow, can('approval_chain')),
        ...item('Administration', '/admin', Settings, session.admin),
      ],
    },
  ].filter((group) => group.items.length > 0)
  return groups.map((group) => ({
    ...group,
    title: t(group.title),
    items: group.items.map((entry) => ({ ...entry, title: t(entry.title) })),
  })) as NavGroupType[]
}
