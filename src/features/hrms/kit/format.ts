import { type FieldDef, type RecordItem } from '../api'
import { tr } from '../i18n/translate'

/** "notice_period" -> "Notice period", in the user's language when a translation exists. */
const ACRONYMS = /\b(hr|id|cv|kpi|ceo|cfo|vat|iban|ip|mfa|pto)\b/gi
export const humanize = (value: string) =>
  tr(
    value
      .replaceAll('_', ' ')
      .replace(/^./, (c) => c.toUpperCase())
      .replace(ACRONYMS, (m) => m.toUpperCase())
  )

let activeLocale: string | undefined
let activeZone: string | undefined
/** Set by the preferences provider; used by every formatter below. */
export function setFormatPrefs(locale?: string, timeZone?: string) {
  activeLocale = locale
  activeZone = timeZone
}
const safeZone = () => {
  if (!activeZone) return undefined
  try {
    new Intl.DateTimeFormat('en', { timeZone: activeZone })
    return activeZone
  } catch {
    return undefined
  }
}

export function formatMonth(value: Date) {
  return value.toLocaleDateString(activeLocale, {
    month: 'long',
    year: 'numeric',
  })
}
export function formatDate(value: unknown) {
  if (typeof value !== 'string' || !value) return '—'
  const date = new Date(value.length === 10 ? `${value}T00:00:00` : value)
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString(activeLocale, { dateStyle: 'medium' })
}

export function formatDateTime(value: unknown) {
  if (typeof value !== 'string' || !value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString(activeLocale, {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: safeZone(),
      })
}

export function formatMoney(value: unknown, currency: string) {
  const n = Number(value)
  if (value === null || value === undefined || value === '' || Number.isNaN(n))
    return '—'
  try {
    return new Intl.NumberFormat(activeLocale, {
      style: 'currency',
      currency,
    }).format(n)
  } catch {
    return `${n.toFixed(2)} ${currency}`
  }
}

export const today = () => new Date().toISOString().slice(0, 10)

/** datetime-local input value <-> ISO string */
export const toLocalInput = (iso: unknown) => {
  if (typeof iso !== 'string' || !iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}
export const fromLocalInput = (value: string) =>
  value ? new Date(value).toISOString() : ''

export function csvEscape(value: unknown) {
  const text = String(value ?? '')
  // Neutralise spreadsheet formula injection.
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text
  return /[",\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe
}

export function downloadBlob(name: string, type: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  URL.revokeObjectURL(url)
}

export function toCsv(columns: string[], rows: unknown[][]) {
  return [columns, ...rows].map((r) => r.map(csvEscape).join(',')).join('\n')
}

/** Excel-readable SpreadsheetML 2003 workbook (opens natively in Excel and LibreOffice). */
export function toExcelXml(
  sheet: string,
  columns: string[],
  rows: unknown[][]
) {
  const esc = (v: unknown) =>
    String(v ?? '').replace(
      /[<>&"]/g,
      (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]!
    )
  const cell = (v: unknown) =>
    typeof v === 'number' && Number.isFinite(v)
      ? `<Cell><Data ss:Type="Number">${v}</Data></Cell>`
      : `<Cell><Data ss:Type="String">${esc(v)}</Data></Cell>`
  const row = (r: unknown[]) => `<Row>${r.map(cell).join('')}</Row>`
  return `<?xml version="1.0"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="${esc(sheet).slice(0, 30)}"><Table>${row(columns)}${rows.map(row).join('')}</Table></Worksheet></Workbook>`
}

/** Parse CSV text (quotes, commas, newlines). */
export function parseCsv(text: string) {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i]
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"'
        i += 1
      } else if (c === '"') quoted = false
      else cell += c
    } else if (c === '"') quoted = true
    else if (c === ',') {
      row.push(cell)
      cell = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i += 1
      row.push(cell)
      cell = ''
      if (row.some((v) => v.trim())) rows.push(row)
      row = []
    } else cell += c
  }
  row.push(cell)
  if (row.some((v) => v.trim())) rows.push(row)
  return rows
}

export function displayValue(
  field: FieldDef,
  item: RecordItem,
  currency: string
): string {
  const value = item.data[field.key]
  if (value === undefined || value === null || value === '')
    return field.sensitive ? 'Restricted' : '—'
  switch (field.type) {
    case 'date':
      return formatDate(value)
    case 'datetime':
      return formatDateTime(value)
    case 'money':
      return formatMoney(value, currency)
    case 'bool':
      return value ? 'Yes' : 'No'
    case 'select':
      return humanize(String(value))
    default:
      return String(value)
  }
}
