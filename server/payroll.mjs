import { z } from 'zod'
import { ROLE_GROUPS } from '../shared/resources.mjs'
import { HttpError, validate } from './http.mjs'
import { audit } from './records.mjs'

/*
 * Payroll architecture
 * --------------------
 * Company policy (salary structures, components, adjustments) is kept apart from
 * national law. Statutory tax and social-security calculation belongs to a
 * versioned `regulatory_package` per country, which must be marked `verified`
 * by an administrator with authoritative sources. No statutory rate is built in
 * and no engine is connected yet, so every entry is stored with
 * statutory = 'not_calculated' and net is a PRE-STATUTORY figure: base pay plus
 * company-defined components minus company-defined deductions. Approving such a
 * run requires an explicit acknowledgement that it is not a statutory payslip.
 */
const round = (n) => Math.round(n * 100) / 100
const money = (n) => round(Number(n) || 0)

export async function runPayroll(db, session, body) {
  if (!ROLE_GROUPS.PAY.includes(session.role))
    throw new HttpError(403, 'You do not have permission for this action')
  const { period_id } = validate(z.strictObject({ period_id: z.uuid() }), body)
  const {
    rows: [period],
  } = await db.query(
    "SELECT id, status, data FROM hr.records WHERE id = $1 AND kind = 'payroll_period' FOR UPDATE",
    [period_id]
  )
  if (!period) throw new HttpError(404, 'Payroll period not found')
  if (!['draft', 'calculated'].includes(period.status))
    throw new HttpError(
      409,
      'Only draft or calculated periods can be (re)calculated'
    )
  const { starts_on: from, ends_on: to, country } = period.data

  const pkg = await db.query(
    `SELECT data->>'version' AS version FROM hr.records WHERE kind = 'regulatory_package' AND status = 'verified'
     AND data->>'country' = $1 AND data->>'effective_from' <= $2
     AND coalesce(data->>'effective_to', '9999-12-31') >= $2 LIMIT 1`,
    [country, to]
  )
  const statutory = pkg.rows[0]
    ? `package_${pkg.rows[0].version}_engine_not_connected`
    : 'no_verified_package'

  await db.query(
    "DELETE FROM hr.records WHERE kind IN ('payroll_entry') AND data->>'period' = $1",
    [period_id]
  )
  const comps = (
    await db.query(
      "SELECT data FROM hr.records WHERE kind = 'salary_component'"
    )
  ).rows.map((r) => r.data)
  const structures = new Map(
    (
      await db.query(
        "SELECT id, data FROM hr.records WHERE kind = 'salary_structure'"
      )
    ).rows.map((r) => [r.id, r.data])
  )
  const employees = await db.query(
    "SELECT id FROM hr.employees WHERE status IN ('active','probation','notice_period','on_leave','onboarding')"
  )
  let count = 0
  const totals = { gross: 0, deductions: 0, net: 0, employer_cost: 0 }
  for (const { id: employeeId } of employees.rows) {
    const comp = (
      await db.query(
        `SELECT data FROM hr.records WHERE kind = 'compensation' AND owner_employee_id = $1 AND data->>'effective_from' <= $2
       ORDER BY data->>'effective_from' DESC LIMIT 1`,
        [employeeId, to]
      )
    ).rows[0]?.data
    if (!comp) continue
    const structure = structures.get(comp.structure)
    if (structure && structure.country !== country) continue
    const base = money(comp.base_salary)
    const lines = [{ name: 'Base salary', type: 'earning', amount: base }]
    const names = (structure?.components ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    let overtimeRate = 0
    for (const c of comps.filter((c) => names.includes(c.name))) {
      const amount = money(
        c.calculation === 'percent_of_base'
          ? (base * Number(c.amount)) / 100
          : c.amount
      )
      if (c.type === 'overtime') overtimeRate += amount
      else lines.push({ name: c.name, type: c.type, amount })
    }
    if (overtimeRate > 0) {
      const { rows } = await db.query(
        `SELECT coalesce(sum(greatest(0, extract(epoch FROM ((data->>'clock_out')::timestamptz - (data->>'clock_in')::timestamptz))/3600
                - coalesce((data->>'break_minutes')::numeric,0)/60 - 8)),0)::float AS hours
         FROM hr.records WHERE kind = 'attendance_entry' AND status = 'approved' AND owner_employee_id = $1
         AND data->>'work_date' BETWEEN $2 AND $3 AND data->>'clock_out' IS NOT NULL`,
        [employeeId, from, to]
      )
      const hours = round(rows[0].hours)
      if (hours > 0)
        lines.push({
          name: `Overtime ${hours} h`,
          type: 'overtime',
          amount: money(hours * overtimeRate),
        })
    }
    const adjustments = await db.query(
      "SELECT data FROM hr.records WHERE kind = 'payroll_adjustment' AND owner_employee_id = $1 AND data->>'period' = $2",
      [employeeId, period_id]
    )
    for (const { data: a } of adjustments.rows) {
      lines.push({
        name: `Adjustment: ${a.reason}`,
        type: a.type === 'deduction' ? 'deduction' : 'earning',
        amount: money(a.amount),
      })
    }
    const earn = ['earning', 'allowance', 'bonus', 'overtime']
    const gross = money(
      lines
        .filter((l) => earn.includes(l.type))
        .reduce((s, l) => s + l.amount, 0)
    )
    const deductions = money(
      lines
        .filter((l) => ['deduction', 'employee_contribution'].includes(l.type))
        .reduce((s, l) => s + l.amount, 0)
    )
    const employer = money(
      lines
        .filter((l) => l.type === 'employer_contribution')
        .reduce((s, l) => s + l.amount, 0)
    )
    const net = money(gross - deductions)
    await db.query(
      `INSERT INTO hr.records (tenant_id, company_id, kind, owner_employee_id, data, created_by) VALUES ($1,$2,'payroll_entry',$3,$4,$5)`,
      [
        session.tenant_id,
        session.company_id,
        employeeId,
        {
          period: period_id,
          employee: employeeId,
          gross,
          deductions,
          net,
          statutory,
          breakdown: JSON.stringify({ lines, employer_contribution: employer }),
        },
        session.user_id,
      ]
    )
    totals.gross += gross
    totals.deductions += deductions
    totals.net += net
    totals.employer_cost += gross + employer
    count += 1
  }
  Object.keys(totals).forEach((k) => (totals[k] = round(totals[k])))
  const history = JSON.stringify([
    {
      at: new Date().toISOString(),
      by: session.email,
      role: session.role,
      to: 'calculated',
      note: `${count} entries · ${statutory}`,
    },
  ])
  await db.query(
    `UPDATE hr.records SET status = 'calculated', data = data || $1::jsonb, history = history || $2::jsonb, revision = revision + 1, updated_at = now() WHERE id = $3`,
    [
      { totals: JSON.stringify({ ...totals, entries: count, statutory }) },
      history,
      period_id,
    ]
  )
  await audit(
    db,
    session,
    'payroll_period.calculated',
    period_id,
    `${count} entries`
  )
  return { entries: count, totals, statutory }
}

/** Called inside the approval transaction: freezes payslips and creates payment records. */
export async function approvePeriod(db, session, period, acknowledged) {
  const entries = await db.query(
    "SELECT owner_employee_id, data FROM hr.records WHERE kind = 'payroll_entry' AND data->>'period' = $1",
    [period.id]
  )
  if (!entries.rowCount)
    throw new HttpError(409, 'Calculate the period before approving it')
  if (
    entries.rows.some(
      (e) =>
        e.data.statutory === 'no_verified_package' ||
        e.data.statutory.endsWith('engine_not_connected')
    ) &&
    !acknowledged
  ) {
    throw new HttpError(
      409,
      'Statutory tax and contributions are not calculated for this run. Confirm that it is a company-policy (pre-statutory) run to approve.'
    )
  }
  for (const e of entries.rows) {
    const payslip = {
      period: period.id,
      employee: e.owner_employee_id,
      gross: e.data.gross,
      deductions: e.data.deductions,
      net: e.data.net,
      statutory: e.data.statutory,
      breakdown: e.data.breakdown,
    }
    await db.query(
      `INSERT INTO hr.records (tenant_id, company_id, kind, owner_employee_id, data, created_by) VALUES ($1,$2,'payslip',$3,$4,$5)`,
      [
        session.tenant_id,
        session.company_id,
        e.owner_employee_id,
        payslip,
        session.user_id,
      ]
    )
    await db.query(
      `INSERT INTO hr.records (tenant_id, company_id, kind, owner_employee_id, status, data, created_by) VALUES ($1,$2,'payment',$3,'pending',$4,$5)`,
      [
        session.tenant_id,
        session.company_id,
        e.owner_employee_id,
        {
          period: period.id,
          employee: e.owner_employee_id,
          amount: e.data.net,
          method: 'bank_transfer',
        },
        session.user_id,
      ]
    )
  }
  await audit(
    db,
    session,
    'payroll_period.payslips_issued',
    period.id,
    `${entries.rowCount} payslips`
  )
}
