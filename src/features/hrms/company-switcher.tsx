import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useRouter } from '@tanstack/react-router'
import { Building2, Check, ChevronsUpDown } from 'lucide-react'
import { toast } from 'sonner'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { api, type Session } from './api'
import { humanize } from './kit/format'
import { useT, T } from './kit/i18n'

type Membership = {
  tenant: string
  company: string
  name: string
  role: string
  current: boolean
}

/** Sidebar header: shows the active company and, when the user belongs to several, switches between them. */
export function CompanySwitcher({ session }: { session: Session }) {
  const t = useT()
  const router = useRouter()
  const queryClient = useQueryClient()
  const { data = [] } = useQuery({
    queryKey: ['companies'],
    queryFn: () => api<Membership[]>('/session/companies'),
    staleTime: 60_000,
  })
  const multiple = data.length > 1

  async function switchTo(target: Membership) {
    try {
      await api('/session/switch', 'POST', {
        tenant: target.tenant,
        company: target.company,
      })
      queryClient.clear()
      await router.invalidate()
      window.location.assign('/')
    } catch (failure) {
      toast.error(failure instanceof Error ? failure.message : 'Switch failed')
    }
  }

  const label = (
    <div className='flex w-full items-center gap-3 overflow-hidden rounded-lg p-2 text-start whitespace-nowrap'>
      <Building2 className='size-5 shrink-0 text-primary' aria-hidden />
      <div className='min-w-0 flex-1'>
        <p className='truncate text-sm font-semibold'>
          <T>TiTech HRMS</T>
        </p>
        <p className='truncate text-xs text-muted-foreground'>
          {session.company_name}
        </p>
      </div>
      {multiple && <ChevronsUpDown className='size-4 shrink-0 opacity-60' />}
    </div>
  )
  if (!multiple) return label
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className='rounded-lg hover:bg-sidebar-accent'
        aria-label={t('Company')}
      >
        {label}
      </DropdownMenuTrigger>
      <DropdownMenuContent align='start' className='w-64'>
        <DropdownMenuLabel>{t('Company')}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {data.map((m) => (
          <DropdownMenuItem
            key={`${m.tenant}/${m.company}`}
            disabled={m.current}
            onClick={() => switchTo(m)}
          >
            <div className='min-w-0 flex-1'>
              <p className='truncate'>{m.name}</p>
              <p className='text-xs text-muted-foreground'>
                {humanize(m.role)}
              </p>
            </div>
            {m.current && <Check className='size-4' />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
