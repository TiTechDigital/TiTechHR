import React from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { ArrowRight, Laptop, Moon, Sun, Users } from 'lucide-react'
import { useSearch } from '@/context/search-provider'
import { useTheme } from '@/context/theme-provider'
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from '@/components/ui/command'
import { type EmployeeRef, api } from '@/features/hrms/api'
import { useT, T } from '@/features/hrms/kit/i18n'
import { useSession } from '@/features/hrms/kit/session'
import { useNavGroups } from '@/features/hrms/nav'
import { ScrollArea } from './ui/scroll-area'

export function CommandMenu() {
  const navigate = useNavigate()
  const { setTheme } = useTheme()
  const { open, setOpen } = useSearch()
  const t = useT()
  const session = useSession()
  const groups = useNavGroups(session)
  const canLookup = session.access.employee_read && session.role !== 'employee'
  const { data: people = [] } = useQuery({
    queryKey: ['lookup', 'employees', 'command'],
    queryFn: () => api<EmployeeRef[]>('/lookup/employees'),
    enabled: open && canLookup,
    staleTime: 60_000,
  })

  const runCommand = React.useCallback(
    (command: () => unknown) => {
      setOpen(false)
      command()
    },
    [setOpen]
  )

  return (
    <CommandDialog modal open={open} onOpenChange={setOpen}>
      <CommandInput placeholder={t('Search pages and people…')} />
      <CommandList>
        <ScrollArea type='hover' className='h-72 pe-1'>
          <CommandEmpty>{t('No results found.')}</CommandEmpty>
          {groups.map((group) => (
            <CommandGroup key={group.title} heading={group.title}>
              {group.items.map((navItem) =>
                'url' in navItem && navItem.url ? (
                  <CommandItem
                    key={navItem.url}
                    value={`${group.title} ${navItem.title}`}
                    onSelect={() =>
                      runCommand(() => navigate({ to: navItem.url }))
                    }
                  >
                    <ArrowRight className='size-3 text-muted-foreground/80' />
                    {navItem.title}
                  </CommandItem>
                ) : null
              )}
            </CommandGroup>
          ))}
          {people.length > 0 && (
            <CommandGroup heading={t('Employees')}>
              {people.map((person) => (
                <CommandItem
                  key={person.id}
                  value={`person ${person.name} ${person.job_title}`}
                  onSelect={() =>
                    runCommand(() =>
                      navigate({
                        to: '/employees/$employeeId',
                        params: { employeeId: person.id },
                      })
                    )
                  }
                >
                  <Users className='size-3 text-muted-foreground/80' />
                  {person.name}
                  <span className='ms-auto text-xs text-muted-foreground'>
                    {person.job_title}
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          )}
          <CommandSeparator />
          <CommandGroup heading='Theme'>
            <CommandItem onSelect={() => runCommand(() => setTheme('light'))}>
              <Sun />{' '}
              <span>
                <T>Light</T>
              </span>
            </CommandItem>
            <CommandItem onSelect={() => runCommand(() => setTheme('dark'))}>
              <Moon className='scale-90' />
              <span>
                <T>Dark</T>
              </span>
            </CommandItem>
            <CommandItem onSelect={() => runCommand(() => setTheme('system'))}>
              <Laptop />
              <span>
                <T>System</T>
              </span>
            </CommandItem>
          </CommandGroup>
        </ScrollArea>
      </CommandList>
    </CommandDialog>
  )
}
