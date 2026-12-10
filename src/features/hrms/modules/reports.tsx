import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Download, FileSpreadsheet } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Main } from '@/components/layout/main'
import { api } from '../api'
import { BarSeries } from '../kit/charts'
import { downloadBlob, humanize, toCsv, toExcelXml } from '../kit/format'
import { T } from '../kit/i18n'
import { EmptyState, ErrorState, PageHeader, Section, Select } from '../kit/ui'

type Report = {
  name: string
  columns: string[]
  rows: Record<string, unknown>[]
}

export const REPORTS = [
  { id: 'headcount', label: 'Headcount', group: 'Workforce', dates: false },
  {
    id: 'departments',
    label: 'Department analytics',
    group: 'Workforce',
    dates: false,
  },
  {
    id: 'turnover',
    label: 'Employee turnover',
    group: 'Workforce',
    dates: false,
  },
  {
    id: 'recruitment',
    label: 'Recruitment',
    group: 'Recruitment',
    dates: false,
  },
  {
    id: 'attendance',
    label: 'Attendance & overtime',
    group: 'Time',
    dates: true,
  },
  { id: 'absence', label: 'Absence', group: 'Time', dates: true },
  { id: 'leave', label: 'Leave', group: 'Time', dates: true },
  { id: 'payroll', label: 'Payroll summary', group: 'Finance', dates: false },
  { id: 'salary', label: 'Salary analytics', group: 'Finance', dates: false },
  { id: 'expenses', label: 'Expenses', group: 'Finance', dates: true },
  {
    id: 'accounting_export',
    label: 'Accounting export',
    group: 'Finance',
    dates: true,
  },
  { id: 'training', label: 'Training', group: 'Development', dates: false },
]

/** Fetches a report and renders chart + table + CSV/Excel export. */
export function ReportView({
  name,
  from,
  to,
}: {
  name: string
  from?: string
  to?: string
}) {
  const query = useQuery({
    queryKey: ['hrms', 'report', name, from, to],
    queryFn: () =>
      api<Report>(
        `/reports/${name}?${new URLSearchParams({ ...(from ? { from } : {}), ...(to ? { to } : {}) })}`
      ),
    retry: false,
  })
  if (query.isPending) return <Skeleton className='h-48 w-full' />
  if (query.isError)
    return <ErrorState error={query.error} retry={() => void query.refetch()} />
  const { columns, rows } = query.data
  if (!rows.length)
    return (
      <EmptyState
        title='No data for this report'
        description='Adjust the date range or add records first.'
      />
    )
  const numeric = columns.filter(
    (c) =>
      rows.every(
        (r) =>
          r[c] === null ||
          r[c] === undefined ||
          (r[c] !== '' && !Number.isNaN(Number(r[c])))
      ) && c !== columns[0]
  )
  // A report shaped "label, group, count" is pivoted so each group becomes a series.
  const groupColumn = columns[1]
  const groups = groupColumn
    ? [...new Set(rows.map((r) => String(r[groupColumn] ?? '')))]
    : []
  const pivot =
    numeric.length === 1 &&
    columns.length === 3 &&
    columns[1] !== numeric[0] &&
    groups.length > 1 &&
    groups.length <= 8
  const pretty = (value: unknown) =>
    typeof value === 'string' && /^[a-z]+(_[a-z]+)*$/.test(value)
      ? humanize(value)
      : String(value)
  let chartRows: Record<string, unknown>[]
  let chartSeries: string[]
  if (pivot) {
    const byLabel = new Map<string, Record<string, unknown>>()
    for (const r of rows) {
      const label = String(r[columns[0]] ?? '')
      const row = byLabel.get(label) ?? { [columns[0]]: label }
      const key = pretty(r[groupColumn])
      row[key] = Number(row[key] ?? 0) + Number(r[numeric[0]] ?? 0)
      byLabel.set(label, row)
    }
    chartRows = [...byLabel.values()]
    chartSeries = groups.map(pretty)
  } else {
    chartRows = rows.map((r) => ({
      ...r,
      ...Object.fromEntries(numeric.map((c) => [c, Number(r[c] ?? 0)])),
    }))
    chartSeries = numeric.slice(0, 3)
  }
  const exportRows = rows.map((r) => columns.map((c) => r[c]))
  return (
    <div className='space-y-4'>
      {numeric.length > 0 && rows.length <= 40 && (
        <BarSeries
          data={chartRows}
          x={columns[0]}
          series={chartSeries}
          stacked={pivot}
        />
      )}
      <div className='flex flex-wrap justify-end gap-2'>
        <Button
          variant='outline'
          size='sm'
          onClick={() =>
            downloadBlob(
              `${name}.csv`,
              'text/csv',
              toCsv(columns.map(humanize), exportRows)
            )
          }
        >
          <Download aria-hidden /> <T>CSV</T>
        </Button>
        <Button
          variant='outline'
          size='sm'
          onClick={() =>
            downloadBlob(
              `${name}.xls`,
              'application/vnd.ms-excel',
              toExcelXml(name, columns.map(humanize), exportRows)
            )
          }
        >
          <FileSpreadsheet aria-hidden /> <T>Excel</T>
        </Button>
      </div>
      <div className='overflow-x-auto rounded-md border'>
        <Table>
          <TableHeader>
            <TableRow>
              {columns.map((c) => (
                <TableHead key={c}>{humanize(c)}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r, i) => (
              <TableRow key={i}>
                {columns.map((c) => (
                  <TableCell key={c}>
                    {r[c] === null || r[c] === undefined ? '—' : pretty(r[c])}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}

export function ReportsPage() {
  const allowed = useQuery({
    queryKey: ['hrms', 'report-list'],
    queryFn: () => api<{ items: string[] }>('/reports'),
  })
  const available = REPORTS.filter((r) => allowed.data?.items.includes(r.id))
  const [chosen, setName] = useState('')
  const name = available.some((r) => r.id === chosen)
    ? chosen
    : (available[0]?.id ?? '')
  const year = new Date().getFullYear()
  const [from, setFrom] = useState(`${year}-01-01`)
  const [to, setTo] = useState(`${year}-12-31`)
  const def = REPORTS.find((r) => r.id === name)
  return (
    <Main id='content' className='space-y-5'>
      <PageHeader
        title='Reports & analytics'
        description='Scoped to your role. Export any report to CSV or Excel.'
      />
      <div className='flex flex-wrap items-end gap-3'>
        <div className='w-64'>
          <Select
            label='Report'
            value={name}
            onChange={setName}
            options={available.map((r) => ({
              value: r.id,
              label: `${r.group} · ${r.label}`,
            }))}
          />
        </div>
        {def?.dates && (
          <>
            <label className='text-sm'>
              <T>From</T>{' '}
              <Input
                type='date'
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                className='w-40'
              />
            </label>
            <label className='text-sm'>
              <T>To</T>{' '}
              <Input
                type='date'
                value={to}
                onChange={(e) => setTo(e.target.value)}
                className='w-40'
              />
            </label>
          </>
        )}
      </div>
      {def ? (
        <Section title={def.label}>
          <ReportView
            key={name}
            name={name}
            from={def.dates ? from : undefined}
            to={def.dates ? to : undefined}
          />
        </Section>
      ) : (
        !allowed.isPending && (
          <EmptyState
            title='No reports available'
            description='Your role has no reports.'
          />
        )
      )}
    </Main>
  )
}
