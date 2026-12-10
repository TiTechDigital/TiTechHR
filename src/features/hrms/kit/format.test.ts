import { BY_KIND, RESOURCES } from '@shared/resources.mjs'
import { describe, expect, it } from 'vitest'
import {
  csvEscape,
  formatMoney,
  humanize,
  parseCsv,
  toCsv,
  toExcelXml,
} from './format'

describe('csv helpers', () => {
  it('neutralises spreadsheet formulas and quotes special characters', () => {
    expect(csvEscape('=SUM(A1)')).toBe("'=SUM(A1)")
    expect(csvEscape('a,b')).toBe('"a,b"')
    expect(csvEscape('say "hi"')).toBe('"say ""hi"""')
  })
  it('round-trips quoted values and newlines', () => {
    const csv = toCsv(['a', 'b'], [['x, y', 'line1\nline2']])
    expect(parseCsv(csv)).toEqual([
      ['a', 'b'],
      ['x, y', 'line1\nline2'],
    ])
  })
  it('escapes XML in Excel export', () => {
    expect(toExcelXml('s', ['h'], [['<b>&']])).toContain('&lt;b&gt;&amp;')
  })
})

describe('formatting', () => {
  it('formats money in the company currency', () => {
    expect(formatMoney(1234.5, 'EUR')).toMatch(/1,234\.50|1\.234,50/)
    expect(formatMoney('', 'EUR')).toBe('—')
  })
  it('humanizes identifiers', () =>
    expect(humanize('notice_period')).toBe('Notice period'))
})

describe('shared resource definitions', () => {
  it('has unique kinds and valid references', () => {
    const kinds = RESOURCES.map((r) => r.kind)
    expect(new Set(kinds).size).toBe(kinds.length)
    for (const resource of RESOURCES) {
      for (const field of resource.fields) {
        if (field.type.startsWith('ref:'))
          expect(BY_KIND[field.type.slice(4)]).toBeDefined()
        if (field.type === 'select')
          expect(field.options?.filter(Boolean).length).toBeGreaterThan(0)
      }
      for (const action of resource.actions)
        for (const from of action.from)
          expect(resource.statuses).toContain(from)
    }
  })
  it('keeps sensitive payroll data off broad roles', () => {
    for (const kind of [
      'bank_account',
      'salary_record',
      'compensation',
      'payslip',
    ]) {
      const all = BY_KIND[kind].access.all as string[]
      expect(all).not.toContain('hr_employee')
      expect(all).not.toContain('department_manager')
    }
  })
})
