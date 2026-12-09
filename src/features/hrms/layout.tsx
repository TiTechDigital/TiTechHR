import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Outlet, useNavigate, useRouter } from '@tanstack/react-router'
import {
  Building2,
  CalendarDays,
  Clock3,
  LayoutDashboard,
  LogOut,
  Users,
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
import { ThemeSwitch } from '@/components/theme-switch'
import { api, type Session } from './api'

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

  return (
    <AuthenticatedLayout
      sidebar={
        <Sidebar collapsible='icon'>
          <SidebarHeader>
            <div className='flex items-center gap-3 overflow-hidden rounded-lg p-2 whitespace-nowrap'>
              <Building2 className='size-5 shrink-0 text-primary' aria-hidden />
              <div className='min-w-0'>
                <p className='truncate text-sm font-semibold'>TiTech HRMS</p>
                <p className='truncate text-xs text-muted-foreground'>
                  {session.company_name}
                </p>
              </div>
            </div>
          </SidebarHeader>
          <SidebarContent>
            <NavGroup
              title='Workforce'
              items={[
                { title: 'Overview', url: '/', icon: LayoutDashboard },
                { title: 'Leave', url: '/leave', icon: CalendarDays },
                { title: 'Attendance', url: '/attendance', icon: Clock3 },
                ...(session.access.employee_read
                  ? [{ title: 'Employees', url: '/employees', icon: Users }]
                  : []),
                ...(session.access.employee_write
                  ? [
                      {
                        title: 'Departments',
                        url: '/departments',
                        icon: Building2,
                      },
                    ]
                  : []),
              ]}
            />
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
          {session.email}
        </span>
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
  )
}
