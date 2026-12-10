import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Outlet, useNavigate, useRouter } from '@tanstack/react-router'
import {
  BarChart3,
  Boxes,
  Building2,
  CalendarDays,
  CheckSquare,
  ClipboardList,
  Clock,
  FileText,
  GraduationCap,
  Landmark,
  LayoutDashboard,
  LogOut,
  Network,
  Receipt,
  Settings,
  Target,
  UserCircle,
  UserPlus,
  Users,
  UsersRound,
  Workflow,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Sidebar,
  SidebarContent,
  SidebarHeader,
  SidebarRail,
} from '@/components/ui/sidebar'
import { AuthenticatedLayout } from '@/components/layout/authenticated-layout'
import { Header } from '@/components/layout/header'
import { NavGroup } from '@/components/layout/nav-group'
import { type NavGroup as NavGroupType } from '@/components/layout/types'
import { ThemeSwitch } from '@/components/theme-switch'
import { api, type Session } from './api'
import { SessionProvider } from './kit/session'
import { BellLink } from './modules/notifications'

export function HrLayout({ session }: { session: Session }) {
  const router = useRouter()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [error, setError] = useState('')
  const [leaving, setLeaving] = useState(false)

  async function signOut() {
    setLeaving(true)
    setError('')
    try {
      await api('/session/logout', 'POST')
      queryClient.clear()
      await navigate({ to: '/sign-in', replace: true })
      await router.invalidate()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Sign-out failed.')
    } finally {
      setLeaving(false)
    }
  }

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
  return (
    <SessionProvider value={session}>
      <AuthenticatedLayout
        sidebar={
          <Sidebar collapsible='icon'>
            <SidebarHeader>
              <div className='flex items-center gap-3 overflow-hidden rounded-lg p-2 whitespace-nowrap'>
                <Building2
                  className='size-5 shrink-0 text-primary'
                  aria-hidden
                />
                <div className='min-w-0'>
                  <p className='truncate text-sm font-semibold'>TiTech HRMS</p>
                  <p className='truncate text-xs text-muted-foreground'>
                    {session.company_name}
                  </p>
                </div>
              </div>
            </SidebarHeader>
            <SidebarContent>
              {groups.map((group) => (
                <NavGroup key={group.title} {...group} />
              ))}
            </SidebarContent>
            <SidebarRail />
          </Sidebar>
        }
      >
        <Header className='border-b'>
          <p className='min-w-0 flex-1 truncate text-sm font-medium'>
            {session.company_name}
          </p>
          <span className='hidden max-w-48 truncate text-sm text-muted-foreground sm:inline'>
            {session.email} · {session.role.replaceAll('_', ' ')}
          </span>
          <BellLink />
          <ThemeSwitch />
          <Button
            type='button'
            variant='ghost'
            size='icon'
            aria-label='Sign out'
            onClick={signOut}
            disabled={leaving}
          >
            <LogOut aria-hidden />
          </Button>
        </Header>
        {error && (
          <p role='alert' className='px-4 pt-3 text-sm text-destructive'>
            {error}
          </p>
        )}
        <Outlet />
      </AuthenticatedLayout>
    </SessionProvider>
  )
}
