import { useState } from 'react'
import { Calculator, Eye, Printer, ShieldAlert } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { type RecordItem } from '../api'
import { tr } from '../i18n/translate'
import { downloadBlob, formatMoney, humanize, toCsv } from '../kit/format'
import {
  useAction,
  useEmployeeLookup,
  useRecords,
  useRefLabels,
} from '../kit/hooks'
import { T } from '../kit/i18n'
import { ModuleTabs } from '../kit/module-tabs'
import { ResourceTable } from '../kit/resource-table'
import { useSession } from '../kit/session'
import { EmptyState, Section, StatusBadge } from '../kit/ui'
import { ReportView } from './reports'

type Line = { name: string; type: string; amount: number }
const parseBreakdown = (
  raw: unknown
): { lines: Line[]; employer_contribution: number } => {
  try {
    return JSON.parse(String(raw))
  } catch {
    return { lines: [], employer_contribution: 0 }
  }
}

export function PayslipView({
  slip,
  close,
}: {
  slip: RecordItem
  close: () => void
}) {
  const session = useSession()
  const periods = useRefLabels('payroll_period')
  const employees = useEmployeeLookup()
  const b = parseBreakdown(slip.data.breakdown)
  const money = (n: unknown) => formatMoney(n, session.currency)
  const name =
    employees.data?.find((e) => e.id === slip.owner_employee_id)?.name ??
    slip.owner_name
  return (
    <Dialog open onOpenChange={(o) => !o && close()}>
      <DialogContent className='max-h-[90vh] overflow-y-auto sm:max-w-2xl'>
        <div className='print-area space-y-4'>
          <DialogHeader>
            <DialogTitle>
              <T>Payslip ·</T> {periods.map.get(String(slip.data.period)) ?? ''}
            </DialogTitle>
            <DialogDescription>
              {name} · {session.company_name}
            </DialogDescription>
          </DialogHeader>
          <Alert>
            <ShieldAlert aria-hidden />
            <AlertTitle>
              <T>Pre-statutory figures</T>
            </AlertTitle>
            <AlertDescription>
              <T>Statutory (</T>
              {humanize(String(slip.data.statutory))}
              <T>
                ): income tax and social contributions are not calculated here.
                Amounts reflect company-defined components only and must not be
                used as a legal payslip until a verified regulatory package is
                connected.
              </T>
            </AlertDescription>
          </Alert>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>
                  <T>Component</T>
                </TableHead>
                <TableHead>
                  <T>Type</T>
                </TableHead>
                <TableHead className='text-end'>
                  <T>Amount</T>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {b.lines.map((l, i) => (
                <TableRow key={i}>
                  <TableCell>{l.name}</TableCell>
                  <TableCell>{humanize(l.type)}</TableCell>
                  <TableCell className='text-end tabular-nums'>
                    {money(l.amount)}
                  </TableCell>
                </TableRow>
              ))}
              <TableRow>
                <TableCell colSpan={2} className='font-medium'>
                  <T>Gross</T>
                </TableCell>
                <TableCell className='text-end font-medium tabular-nums'>
                  {money(slip.data.gross)}
                </TableCell>
              </TableRow>
              <TableRow>
                <TableCell colSpan={2} className='font-medium'>
                  <T>Deductions</T>
                </TableCell>
                <TableCell className='text-end font-medium tabular-nums'>
                  {money(slip.data.deductions)}
                </TableCell>
              </TableRow>
              <TableRow>
                <TableCell colSpan={2} className='font-semibold'>
                  <T>Net (pre-statutory)</T>
                </TableCell>
                <TableCell className='text-end font-semibold tabular-nums'>
                  {money(slip.data.net)}
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
        <div className='flex justify-end gap-2 print:hidden'>
          <Button variant='outline' onClick={() => window.print()}>
            <Printer aria-hidden /> <T>Print / save as PDF</T>
          </Button>
          <Button
            variant='outline'
            onClick={() =>
              downloadBlob(
                'payslip.csv',
                'text/csv',
                toCsv(
                  ['Component', 'Type', 'Amount'],
                  [
                    ...b.lines.map((l) => [l.name, l.type, l.amount]),
                    ['Gross', '', slip.data.gross],
                    ['Deductions', '', slip.data.deductions],
                    ['Net', '', slip.data.net],
                  ]
                )
              )
            }
          >
            <T>CSV</T>
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

export function PayslipList({ ownerId }: { ownerId?: string }) {
  const [open, setOpen] = useState<RecordItem | null>(null)
  return (
    <>
      <ResourceTable
        kind='payslip'
        ownerId={ownerId}
        readOnly
        title='Payslip history'
        rowExtra={(item) => (
          <Button variant='ghost' size='sm' onClick={() => setOpen(item)}>
            <Eye aria-hidden /> <T>View</T>
          </Button>
        )}
      />
      {open && <PayslipView slip={open} close={() => setOpen(null)} />}
    </>
  )
}

function Periods() {
  const run = useAction<{ entries: number }>(
    'payroll-run',
    'Payroll calculated'
  )
  const [viewing, setViewing] = useState<RecordItem | null>(null)
  return (
    <div className='space-y-4'>
      <Alert>
        <ShieldAlert aria-hidden />
        <AlertTitle>
          <T>Company policy and national law are separate</T>
        </AlertTitle>
        <AlertDescription>
          <T>
            Runs calculate base pay, allowances, bonuses, overtime, adjustments
            and company-defined deductions. Statutory tax and contributions
            require a verified country regulatory package (see the Regulatory
            tab); none is assumed. Approval requires explicit acknowledgement
            for pre-statutory runs.
          </T>
        </AlertDescription>
      </Alert>
      <ResourceTable
        kind='payroll_period'
        title='Payroll periods'
        pageSize={10}
        rowExtra={(item) => (
          <>
            {['draft', 'calculated'].includes(String(item.status)) && (
              <Button
                size='sm'
                variant='outline'
                disabled={run.isPending}
                onClick={() => run.mutate({ period_id: item.id })}
              >
                <Calculator aria-hidden />{' '}
                {item.status === 'draft' ? tr('Calculate') : tr('Recalculate')}
              </Button>
            )}
            {item.data.totals !== undefined && (
              <Button
                size='sm'
                variant='ghost'
                onClick={() => setViewing(item)}
              >
                <Eye aria-hidden /> <T>Totals</T>
              </Button>
            )}
          </>
        )}
      />
      {viewing && (
        <PeriodSummary period={viewing} close={() => setViewing(null)} />
      )}
    </div>
  )
}

function PeriodSummary({
  period,
  close,
}: {
  period: RecordItem
  close: () => void
}) {
  const session = useSession()
  const totals = (() => {
    try {
      return JSON.parse(String(period.data.totals))
    } catch {
      return null
    }
  })()
  const entries = useRecords('payroll_entry', { page_size: 500, filters: {} })
  const rows = (entries.data?.items ?? []).filter(
    (e) => e.data.period === period.id
  )
  return (
    <Dialog open onOpenChange={(o) => !o && close()}>
      <DialogContent className='max-h-[90vh] overflow-y-auto sm:max-w-3xl'>
        <DialogHeader>
          <DialogTitle>{String(period.data.name)}</DialogTitle>
          <DialogDescription>
            <StatusBadge status={period.status} />
          </DialogDescription>
        </DialogHeader>
        {totals && (
          <dl className='grid gap-3 sm:grid-cols-4'>
            {(['gross', 'deductions', 'net', 'employer_cost'] as const).map(
              (k) => (
                <div key={k}>
                  <dt className='text-xs text-muted-foreground'>
                    {humanize(k)}
                  </dt>
                  <dd className='font-semibold tabular-nums'>
                    {formatMoney(totals[k], session.currency)}
                  </dd>
                </div>
              )
            )}
          </dl>
        )}
        {rows.length === 0 ? (
          <EmptyState title='No entries' />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>
                  <T>Employee</T>
                </TableHead>
                <TableHead className='text-end'>
                  <T>Gross</T>
                </TableHead>
                <TableHead className='text-end'>
                  <T>Deductions</T>
                </TableHead>
                <TableHead className='text-end'>
                  <T>Net</T>
                </TableHead>
                <TableHead>
                  <T>Statutory</T>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell>{r.owner_name}</TableCell>
                  <TableCell className='text-end tabular-nums'>
                    {formatMoney(r.data.gross, session.currency)}
                  </TableCell>
                  <TableCell className='text-end tabular-nums'>
                    {formatMoney(r.data.deductions, session.currency)}
                  </TableCell>
                  <TableCell className='text-end tabular-nums'>
                    {formatMoney(r.data.net, session.currency)}
                  </TableCell>
                  <TableCell>{humanize(String(r.data.statutory))}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </DialogContent>
    </Dialog>
  )
}

const COUNTRIES: [string, string][] = [
  ['AL', 'Albania'],
  ['AT', 'Austria'],
  ['BE', 'Belgium'],
  ['BG', 'Bulgaria'],
  ['HR', 'Croatia'],
  ['CY', 'Cyprus'],
  ['CZ', 'Czechia'],
  ['DK', 'Denmark'],
  ['EE', 'Estonia'],
  ['FI', 'Finland'],
  ['FR', 'France'],
  ['DE', 'Germany'],
  ['GR', 'Greece'],
  ['HU', 'Hungary'],
  ['IE', 'Ireland'],
  ['IT', 'Italy'],
  ['LV', 'Latvia'],
  ['LT', 'Lithuania'],
  ['LU', 'Luxembourg'],
  ['MT', 'Malta'],
  ['NL', 'Netherlands'],
  ['PL', 'Poland'],
  ['PT', 'Portugal'],
  ['RO', 'Romania'],
  ['SK', 'Slovakia'],
  ['SI', 'Slovenia'],
  ['ES', 'Spain'],
  ['SE', 'Sweden'],
]

function Regulatory() {
  const packages = useRecords('regulatory_package', { page_size: 500 })
  const byCountry = new Map<string, RecordItem[]>()
  for (const p of packages.data?.items ?? [])
    byCountry.set(String(p.data.country), [
      ...(byCountry.get(String(p.data.country)) ?? []),
      p,
    ])
  return (
    <div className='space-y-4'>
      <Section
        title='Country coverage'
        description='Italy and Albania are the first integration targets. A country is available for statutory calculation only with a verified, effective-dated package that cites authoritative sources.'
      >
        <div className='grid gap-2 sm:grid-cols-2 xl:grid-cols-4'>
          {COUNTRIES.map(([code, name]) => {
            const list = byCountry.get(code) ?? []
            const verified = list.find((p) => p.status === 'verified')
            const status = verified
              ? 'verified'
              : (list[0]?.status ?? 'not_available')
            return (
              <div
                key={code}
                className='flex items-center justify-between rounded-md border px-3 py-2 text-sm'
              >
                <span>
                  {name}
                  {['IT', 'AL'].includes(code) && (
                    <span className='ms-1 text-xs text-muted-foreground'>
                      <T>(first)</T>
                    </span>
                  )}
                </span>
                {status === 'not_available' ? (
                  <span className='text-xs text-muted-foreground'>
                    <T>Not available</T>
                  </span>
                ) : (
                  <StatusBadge status={status} />
                )}
              </div>
            )
          })}
        </div>
      </Section>
      <ResourceTable
        kind='regulatory_package'
        title='Regulatory packages'
        description='Each package is versioned and effective-dated. Verification requires an administrator.'
      />
    </div>
  )
}

export function PayrollPage() {
  const session = useSession()
  const year = new Date().getFullYear()
  return (
    <ModuleTabs
      title='Payroll'
      description='Compensation, periods, runs, payslips, payments and regulatory packages.'
      tabs={[
        {
          id: 'periods',
          label: 'Payroll runs',
          content: <Periods />,
          visible: !!session.resources.payroll_period?.read,
        },
        { id: 'compensation', label: 'Compensation', kind: 'compensation' },
        {
          id: 'structures',
          label: 'Salary structures',
          kind: 'salary_structure',
        },
        { id: 'components', label: 'Components', kind: 'salary_component' },
        { id: 'adjustments', label: 'Adjustments', kind: 'payroll_adjustment' },
        {
          id: 'payslips',
          label: 'Payslips',
          content: <PayslipList />,
          visible: !!session.resources.payslip?.read,
        },
        { id: 'payments', label: 'Payments', kind: 'payment' },
        {
          id: 'regulatory',
          label: 'Regulatory',
          content: <Regulatory />,
          visible: !!session.resources.regulatory_package?.read,
        },
        {
          id: 'salary_records',
          label: 'Salary history',
          kind: 'salary_record',
        },
        {
          id: 'reports',
          label: 'Reports & export',
          content: (
            <ReportView
              name='payroll'
              from={`${year}-01-01`}
              to={`${year}-12-31`}
            />
          ),
          visible: !!session.resources.payroll_period?.read,
        },
      ]}
    />
  )
}
