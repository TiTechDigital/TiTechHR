import { useState } from 'react'
import { FilePlus2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { type RecordItem } from '../api'
import { tr } from '../i18n/translate'
import { formatDate } from '../kit/format'
import { useRecords } from '../kit/hooks'
import { T } from '../kit/i18n'
import { ModuleTabs } from '../kit/module-tabs'
import { RecordDialog } from '../kit/record-form'
import { ResourceTable } from '../kit/resource-table'
import { EmptyState, ErrorState, Section } from '../kit/ui'
import { PayslipList } from './payroll'

export function DocumentList({
  ownerId,
  title = 'Documents',
}: {
  ownerId?: string
  title?: string
}) {
  const [version, setVersion] = useState<RecordItem | null>(null)
  return (
    <>
      <ResourceTable
        kind='document'
        ownerId={ownerId}
        title={title}
        createLabel='Upload document'
        rowExtra={(item) =>
          item.can_edit ? (
            <Button size='sm' variant='ghost' onClick={() => setVersion(item)}>
              <FilePlus2 aria-hidden /> <T>New version</T>
            </Button>
          ) : null
        }
      />
      {version && (
        <RecordDialog
          kind='document'
          title='Upload new version'
          close={() => setVersion(null)}
          defaults={{
            title: version.data.title,
            category: version.data.category,
            visibility: version.data.visibility,
            employee: version.owner_employee_id,
            version: Number(version.data.version ?? 1) + 1,
            previous: version.id,
            expires_on: version.data.expires_on,
          }}
        />
      )}
    </>
  )
}

function Expiring() {
  const docs = useRecords('document', {
    page_size: 500,
    sort: 'expires_on',
    dir: 'asc',
  })
  const certs = useRecords('certification', {
    page_size: 500,
    sort: 'expires_on',
    dir: 'asc',
  })
  const now = new Date()
  const today = now.toISOString().slice(0, 10)
  const horizon = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 90
  )
    .toISOString()
    .slice(0, 10)
  const rows = [
    ...(docs.data?.items ?? []).map((d) => ({
      ...d,
      label: String(d.data.title),
      type: 'Document',
    })),
    ...(certs.data?.items ?? []).map((d) => ({
      ...d,
      label: String(d.data.name),
      type: 'Certification',
    })),
  ]
    .filter(
      (d) =>
        d.data.expires_on &&
        String(d.data.expires_on) <= horizon &&
        d.status !== 'archived'
    )
    .sort((a, b) =>
      String(a.data.expires_on).localeCompare(String(b.data.expires_on))
    )
  if (docs.isError) return <ErrorState error={docs.error} />
  return (
    <Section
      title='Expiring within 90 days'
      description='Reminders are sent to HR and the owner 30 days before expiry.'
    >
      {rows.length === 0 ? (
        <EmptyState title='Nothing is expiring soon' />
      ) : (
        <ul className='divide-y'>
          {rows.map((r) => (
            <li
              key={r.id}
              className='flex flex-wrap items-center gap-3 py-2 text-sm'
            >
              <span className='font-medium'>{r.label}</span>
              <span className='text-muted-foreground'>
                {r.type} · {r.owner_name ?? tr('Company')}
              </span>
              <span className='ms-auto' />
              <Badge
                variant={
                  String(r.data.expires_on) < today
                    ? 'destructive'
                    : 'secondary'
                }
              >
                {String(r.data.expires_on) < today
                  ? tr('Expired ')
                  : tr('Expires ')}
                {formatDate(r.data.expires_on)}
              </Badge>
            </li>
          ))}
        </ul>
      )}
    </Section>
  )
}

export function DocumentsPage() {
  return (
    <ModuleTabs
      title='Documents'
      description='Employee documents, contracts, certificates, policies and payslips with version history.'
      tabs={[
        {
          id: 'library',
          label: 'Library',
          content: <DocumentList />,
          visible: true,
        },
        {
          id: 'expiring',
          label: 'Expiring',
          content: <Expiring />,
          visible: true,
        },
        { id: 'policies', label: 'Company policies', kind: 'policy' },
        {
          id: 'payslips',
          label: 'Payslips',
          content: <PayslipList />,
          visible: true,
        },
      ]}
    />
  )
}
