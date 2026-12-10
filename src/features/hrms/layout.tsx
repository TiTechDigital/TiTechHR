import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Outlet, useNavigate, useRouter } from '@tanstack/react-router'
import { LogOut } from 'lucide-react'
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
import { Search } from '@/components/search'
import { ThemeSwitch } from '@/components/theme-switch'
import { api, type Session } from './api'
import { CompanySwitcher } from './company-switcher'
import { humanize } from './kit/format'
import { PreferencesProvider, useT } from './kit/i18n'
import { SessionProvider } from './kit/session'
import { BellLink } from './modules/notifications'
import { useNavGroups } from './nav'

export function HrLayout({ session }: { session: Session }) {
  return (
    <SessionProvider value={session}>
      <PreferencesProvider fallbackTimeZone={session.time_zone}>
        <Shell session={session} />
      </PreferencesProvider>
    </SessionProvider>
  )
}

function Shell({ session }: { session: Session }) {
  const t = useT()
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

  const groups = useNavGroups(session)
  return (
    <>
      <AuthenticatedLayout
        sidebar={
          <Sidebar collapsible='icon'>
            <SidebarHeader>
              <CompanySwitcher session={session} />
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
          <p className='hidden min-w-0 truncate text-sm font-medium md:block'>
            {session.company_name}
          </p>
          <Search className='me-auto' placeholder={t('Search')} />
          <div
            className='hidden max-w-56 min-w-0 text-end leading-tight sm:block'
            title={session.email}
          >
            <p className='truncate text-sm font-medium'>{session.email}</p>
            <p className='truncate text-xs text-muted-foreground'>
              {humanize(session.role)}
            </p>
          </div>
          <BellLink />
          <ThemeSwitch />
          <Button
            type='button'
            variant='ghost'
            size='icon'
            aria-label={t('Sign out')}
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
    </>
  )
}
