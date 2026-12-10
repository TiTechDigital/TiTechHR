import { type ReactNode } from 'react'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Main } from '@/components/layout/main'
import { tr } from '../i18n/translate'
import { ResourceTable, type ResourceTableProps } from './resource-table'
import { useSession } from './session'
import { PageHeader } from './ui'

export type TabDef = {
  id: string
  label: string
  /** Resource kind rendered as a table, or custom content. */
  kind?: string
  table?: Partial<ResourceTableProps>
  content?: ReactNode
  /** Hide when the user cannot read this kind (default for kind tabs). */
  visible?: boolean
}

/** Tabbed module page; the active tab is kept in the URL (?tab=). */
export function ModuleTabs({
  title,
  description,
  tabs,
  actions,
}: {
  title: string
  description?: string
  tabs: TabDef[]
  actions?: ReactNode
}) {
  const session = useSession()
  const navigate = useNavigate()
  const search = useSearch({ strict: false }) as { tab?: string }
  const shown = tabs.filter(
    (t) => t.visible ?? (t.kind ? !!session.resources[t.kind]?.read : true)
  )
  const active = shown.find((t) => t.id === search.tab)?.id ?? shown[0]?.id
  return (
    <Main id='content' className='space-y-5'>
      <PageHeader title={title} description={description} actions={actions} />
      <Tabs
        value={active}
        onValueChange={(tab) =>
          void navigate({
            to: '.',
            search: ((prev: Record<string, unknown>) => ({
              ...prev,
              tab,
            })) as never,
            replace: true,
          })
        }
      >
        <TabsList className='h-auto flex-wrap justify-start'>
          {shown.map((t) => (
            <TabsTrigger key={t.id} value={t.id}>
              {tr(t.label)}
            </TabsTrigger>
          ))}
        </TabsList>
        {shown.map((t) => (
          <TabsContent key={t.id} value={t.id} className='mt-4'>
            {t.kind ? <ResourceTable kind={t.kind} {...t.table} /> : t.content}
          </TabsContent>
        ))}
      </Tabs>
    </Main>
  )
}
