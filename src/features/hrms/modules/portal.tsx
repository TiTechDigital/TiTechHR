import { Link } from '@tanstack/react-router'
import { Main } from '@/components/layout/main'
import { useEmployeeLookup } from '../kit/hooks'
import { T } from '../kit/i18n'
import { ModuleTabs } from '../kit/module-tabs'
import { ResourceTable } from '../kit/resource-table'
import { useSession } from '../kit/session'
import { EmptyState, PageHeader, Section } from '../kit/ui'
import { ClockWidget } from './attendance'
import { DocumentList } from './documents'
import { BalanceCards } from './leave'
import { PayslipList } from './payroll'
import { ContactsAndBank, PersonalDetails } from './personal'

function Overview({ employeeId }: { employeeId: string }) {
  const session = useSession()
  const employees = useEmployeeLookup()
  const me = employees.data?.find((e) => e.id === employeeId)
  return (
    <div className='space-y-4'>
      <Section
        title={me?.name ?? session.email}
        description={
          me
            ? `${me.job_title}${me.department ? ` · ${me.department}` : ''}`
            : undefined
        }
      >
        <p className='text-sm text-muted-foreground'>
          <T>Signed in to</T> {session.company_name}
          <T>. Your employment record is</T>{' '}
          <Link
            to='/employees/$employeeId'
            params={{ employeeId }}
            className='underline'
          >
            <T>available here</T>
          </Link>
          .
        </p>
      </Section>
      <ClockWidget />
      <Section title='Leave balances'>
        <BalanceCards />
      </Section>
    </div>
  )
}

/** Employee self-service portal. Everything is scoped to the signed-in employee by the API. */
export function PortalPage() {
  const session = useSession()
  const id = session.employee_id
  if (!id) {
    return (
      <Main id='content' className='space-y-5'>
        <PageHeader title='My space' />
        <EmptyState
          title='No employee record linked'
          description='Ask an administrator to link your account to an employee record to use self-service.'
        />
      </Main>
    )
  }
  return (
    <ModuleTabs
      title='My space'
      description='Your information, time, leave, pay, expenses and requests.'
      tabs={[
        {
          id: 'overview',
          label: 'Overview',
          content: <Overview employeeId={id} />,
          visible: true,
        },
        {
          id: 'profile',
          label: 'Personal details',
          content: (
            <div className='space-y-6'>
              <PersonalDetails employeeId={id} />
              <ContactsAndBank employeeId={id} />
            </div>
          ),
          visible: true,
        },
        {
          id: 'payslips',
          label: 'Payslips',
          content: <PayslipList ownerId={id} />,
          visible: true,
        },
        {
          id: 'leave',
          label: 'Leave',
          content: (
            <ResourceTable
              kind='leave_request'
              ownerId={id}
              title='My leave requests'
            />
          ),
          visible: true,
        },
        {
          id: 'time',
          label: 'Time & attendance',
          content: (
            <div className='space-y-6'>
              <ClockWidget />
              <ResourceTable
                kind='attendance_entry'
                ownerId={id}
                title='My attendance'
              />
              <ResourceTable
                kind='timesheet'
                ownerId={id}
                title='My timesheets'
              />
              <ResourceTable
                kind='attendance_correction'
                ownerId={id}
                title='Corrections'
              />
            </div>
          ),
          visible: true,
        },
        {
          id: 'expenses',
          label: 'Expenses',
          content: (
            <div className='space-y-6'>
              <ResourceTable
                kind='expense_claim'
                ownerId={id}
                title='My expense claims'
              />
              <ResourceTable
                kind='mileage_claim'
                ownerId={id}
                title='My mileage claims'
              />
            </div>
          ),
          visible: true,
        },
        {
          id: 'documents',
          label: 'Documents',
          content: (
            <div className='space-y-6'>
              <DocumentList ownerId={id} title='My documents' />
              <ResourceTable kind='policy' title='Company policies' readOnly />
            </div>
          ),
          visible: true,
        },
        {
          id: 'equipment',
          label: 'Equipment',
          content: (
            <ResourceTable
              kind='asset_assignment'
              ownerId={id}
              title='Assigned equipment'
              readOnly
            />
          ),
          visible: true,
        },
        {
          id: 'training',
          label: 'Training',
          content: (
            <div className='space-y-6'>
              <ResourceTable
                kind='enrolment'
                ownerId={id}
                title='My enrolments'
              />
              <ResourceTable
                kind='certification'
                ownerId={id}
                title='My certifications'
              />
              <ResourceTable
                kind='objective'
                ownerId={id}
                title='My objectives'
              />
            </div>
          ),
          visible: true,
        },
        {
          id: 'requests',
          label: 'HR requests',
          content: (
            <ResourceTable
              kind='hr_request'
              ownerId={id}
              title='My HR requests'
              createLabel='New HR request'
            />
          ),
          visible: true,
        },
      ]}
    />
  )
}
