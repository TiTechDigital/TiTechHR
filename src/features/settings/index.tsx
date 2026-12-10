import { Outlet } from '@tanstack/react-router'
import { Monitor, Palette, ShieldCheck, SlidersHorizontal } from 'lucide-react'
import { Separator } from '@/components/ui/separator'
import { Main } from '@/components/layout/main'
import { useT } from '@/features/hrms/kit/i18n'
import { SidebarNav } from './components/sidebar-nav'

export function Settings() {
  const t = useT()
  const items = [
    {
      title: t('Preferences'),
      href: '/settings',
      icon: <SlidersHorizontal size={18} />,
    },
    {
      title: t('Security'),
      href: '/settings/security',
      icon: <ShieldCheck size={18} />,
    },
    {
      title: t('Appearance'),
      href: '/settings/appearance',
      icon: <Palette size={18} />,
    },
    {
      title: t('Display'),
      href: '/settings/display',
      icon: <Monitor size={18} />,
    },
  ]
  return (
    <Main fixed>
      <div className='space-y-0.5'>
        <h1 className='text-2xl font-bold tracking-tight md:text-3xl'>
          {t('Settings')}
        </h1>
        <p className='text-muted-foreground'>
          Language, regional format, sign-in security and appearance for your
          own account.
        </p>
      </div>
      <Separator className='my-4 lg:my-6' />
      <div className='flex flex-1 flex-col space-y-2 overflow-hidden md:space-y-2 lg:flex-row lg:space-y-0 lg:space-x-12'>
        <aside className='top-0 lg:sticky lg:w-1/5'>
          <SidebarNav items={items} />
        </aside>
        <div className='flex w-full overflow-y-hidden p-1'>
          <Outlet />
        </div>
      </div>
    </Main>
  )
}
