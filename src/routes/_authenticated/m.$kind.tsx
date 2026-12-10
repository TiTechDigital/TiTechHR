import { createFileRoute } from '@tanstack/react-router'
import { BY_KIND } from '@shared/resources.mjs'
import { Main } from '@/components/layout/main'
import { ResourceTable } from '@/features/hrms/kit/resource-table'
import { EmptyState, PageHeader } from '@/features/hrms/kit/ui'

export const Route = createFileRoute('/_authenticated/m/$kind')({
  component: function ResourcePage() {
    const { kind } = Route.useParams()
    const { session } = Route.useRouteContext()
    const resource = BY_KIND[kind]
    return (
      <Main id='content' className='space-y-5'>
        {resource && session.resources[kind]?.read ? (
          <>
            <PageHeader title={resource.plural} />
            <ResourceTable kind={kind} />
          </>
        ) : (
          <EmptyState
            title='Not available'
            description='This area does not exist or you do not have access to it.'
          />
        )}
      </Main>
    )
  },
})
