import { useState } from 'react'
import { BY_KIND } from '@shared/resources.mjs'
import { Pencil } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { tr } from '../i18n/translate'
import { useRecords } from '../kit/hooks'
import { T } from '../kit/i18n'
import { RecordDialog } from '../kit/record-form'
import { Cell, ResourceTable } from '../kit/resource-table'
import { useCan, useSession } from '../kit/session'
import { ErrorState, Section } from '../kit/ui'

/** Personal information (birth date, contacts, address, national ID) for one employee. */
export function PersonalDetails({
  employeeId,
  title = 'Personal information',
}: {
  employeeId: string
  title?: string
}) {
  const session = useSession()
  const can = useCan('employee_detail')
  const query = useRecords('employee_detail', {
    owner: employeeId,
    page_size: 1,
  })
  const [editing, setEditing] = useState(false)
  const resource = BY_KIND.employee_detail
  const record = query.data?.items[0] ?? null
  const fields = resource.fields.filter((f) => f.key !== 'employee')
  if (query.isPending) return <Skeleton className='h-32 w-full' />
  if (query.isError)
    return <ErrorState error={query.error} retry={() => void query.refetch()} />
  const editable = record ? record.can_edit : can.create
  return (
    <Section
      title={title}
      description={
        can.write
          ? undefined
          : tr(
              'You can update your phone, personal email and address. Other details are managed by HR.'
            )
      }
      actions={
        editable && (
          <Button size='sm' variant='outline' onClick={() => setEditing(true)}>
            <Pencil aria-hidden /> {record ? tr('Edit') : tr('Add details')}
          </Button>
        )
      }
    >
      {record ? (
        <dl className='grid gap-4 sm:grid-cols-2 lg:grid-cols-3'>
          {fields.map((f) => (
            <div key={f.key}>
              <dt className='text-sm text-muted-foreground'>{f.label}</dt>
              <dd className='font-medium break-words'>
                <Cell field={f} item={record} currency={session.currency} />
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className='text-sm text-muted-foreground'>
          <T>No personal details recorded yet.</T>
        </p>
      )}
      {editing && (
        <RecordDialog
          kind='employee_detail'
          record={record}
          defaults={{ employee: employeeId }}
          close={() => setEditing(false)}
          title={
            record
              ? tr('Edit personal information')
              : tr('Add personal information')
          }
        />
      )}
    </Section>
  )
}

/** Emergency contacts and bank accounts. */
export function ContactsAndBank({ employeeId }: { employeeId: string }) {
  return (
    <div className='space-y-6'>
      <ResourceTable
        kind='emergency_contact'
        ownerId={employeeId}
        title='Emergency contacts'
        pageSize={10}
      />
      <ResourceTable
        kind='bank_account'
        ownerId={employeeId}
        title='Bank information'
        description='Visible to payroll and the employee only.'
        pageSize={5}
      />
    </div>
  )
}
