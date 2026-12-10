import { z } from 'zod'
import { ROLE_GROUPS } from '../shared/resources.mjs'
import { HttpError, validate } from './http.mjs'
import { audit, leaveBalance, me, readScope, resourceFor } from './records.mjs'

const { HR, REC } = ROLE_GROUPS
const PAYFIN = [...ROLE_GROUPS.PAY, 'finance_manager']
const num = (v) => Number(v ?? 0)

export async function lookupEmployees(db) {
  const { rows } = await db.query(
    `SELECT e.id, e.first_name, e.last_name, e.job_title, e.status, e.manager_id, d.name AS department
     FROM hr.employees e LEFT JOIN hr.departments d ON d.id = e.department_id ORDER BY e.last_name, e.first_name`
  )
  return rows.map((r) => ({ ...r, name: `${r.first_name} ${r.last_name}` }))
}

export async function notifications(db, session) {
  const { rows } = await db.query(
    `SELECT id, title, body, link, category, read_at, created_at FROM hr.notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50`,
    [session.user_id]
  )
  const unread = rows.filter((r) => !r.read_at).length
  return { items: rows, unread }
}
export async function markRead(db, session, body) {
  const { id } = validate(
    z.strictObject({ id: z.uuid().optional() }),
    body ?? {}
  )
  await db.query(
    'UPDATE hr.notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL AND ($2::uuid IS NULL OR id = $2)',
    [session.user_id, id ?? null]
  )
  return { ok: true }
}

export async function balances(db, session, parameters) {
  const input = validate(
    z.object({
      employee: z.uuid().optional(),
      year: z.coerce
        .number()
        .int()
        .min(2000)
        .max(2100)
        .default(new Date().getUTCFullYear()),
    }),
    Object.fromEntries(parameters)
  )
  const employee = await me(db, session)
  const target = input.employee ?? employee?.id
  if (!target) return []
  // Reuse the record scope for leave allocations to authorise the lookup.
  const values = [target]
  const scope = await readScope(
    db,
    session,
    resourceFor('leave_allocation'),
    values
  )
  const probe = await db.query(
    `SELECT 1 FROM hr.employees e WHERE e.id = $1 AND (${scope.replaceAll('r.owner_employee_id', 'e.id')})`,
    values
  )
  const own = employee && target === employee.id
  const team =
    session.role === 'department_manager' &&
    (
      await db.query(
        'SELECT 1 FROM hr.employees WHERE id = $1 AND manager_id = $2',
        [target, employee?.id]
      )
    ).rowCount
  if (!own && !team && !probe.rowCount)
    throw new HttpError(
      403,
      'You do not have permission to view these balances'
    )
  return leaveBalance(db, target, input.year)
}

export async function insights(db, session) {
  const employee = await me(db, session)
  const seesAll = HR.includes(session.role)
  const out = { role: session.role }
  const teamClause = seesAll
    ? 'TRUE'
    : session.role === 'department_manager' && employee
      ? `e.manager_id = '${employee.id}' OR e.id = '${employee.id}'`
      : employee
        ? `e.id = '${employee.id}'`
        : 'FALSE'
  if (seesAll || session.role === 'department_manager') {
    const bd = await db.query(
      `SELECT e.id, e.first_name || ' ' || e.last_name AS name, r.data->>'birth_date' AS d FROM hr.records r JOIN hr.employees e ON e.id = r.owner_employee_id
       WHERE r.kind = 'employee_detail' AND r.data->>'birth_date' IS NOT NULL AND (${teamClause})`
    )
    const now = new Date()
    const upcoming = (iso) => {
      const [, m, d] = iso.split('-').map(Number)
      let next = new Date(Date.UTC(now.getUTCFullYear(), m - 1, d))
      if (
        next <
        new Date(
          Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
        )
      )
        next = new Date(Date.UTC(now.getUTCFullYear() + 1, m - 1, d))
      return Math.round(
        (next -
          Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())) /
          86400000
      )
    }
    out.birthdays = bd.rows
      .map((r) => ({ id: r.id, name: r.name, in_days: upcoming(r.d) }))
      .filter((r) => r.in_days <= 30)
      .sort((a, b) => a.in_days - b.in_days)
      .slice(0, 8)
    const an = await db.query(
      `SELECT e.id, e.first_name || ' ' || e.last_name AS name, e.hire_date::text AS d FROM hr.employees e WHERE e.status <> 'terminated' AND (${teamClause})`
    )
    out.anniversaries = an.rows
      .map((r) => ({
        id: r.id,
        name: r.name,
        in_days: upcoming(r.d),
        years:
          now.getUTCFullYear() -
          Number(r.d.slice(0, 4)) +
          (upcoming(r.d) > 0 && new Date(r.d).getUTCMonth() <= now.getUTCMonth()
            ? 0
            : 0),
      }))
      .filter((r) => r.in_days <= 30 && r.years > 0)
      .sort((a, b) => a.in_days - b.in_days)
      .slice(0, 8)
    const att = await db.query(
      `SELECT count(DISTINCT r.owner_employee_id)::int AS present FROM hr.records r JOIN hr.employees e ON e.id = r.owner_employee_id
       WHERE r.kind = 'attendance_entry' AND r.data->>'work_date' = to_char(current_date,'YYYY-MM-DD') AND (${teamClause})`
    )
    const leave = await db.query(
      `SELECT count(DISTINCT r.owner_employee_id)::int AS away FROM hr.records r JOIN hr.employees e ON e.id = r.owner_employee_id
       WHERE r.kind = 'leave_request' AND r.status = 'approved' AND r.data->>'from_date' <= to_char(current_date,'YYYY-MM-DD')
       AND r.data->>'to_date' >= to_char(current_date,'YYYY-MM-DD') AND (${teamClause})`
    )
    out.attendance = {
      present_today: att.rows[0].present,
      on_leave_today: leave.rows[0].away,
    }
    const absence = await db.query(
      `SELECT to_char(date_trunc('month', (r.data->>'from_date')::date), 'YYYY-MM') AS month, sum((r.data->>'days')::numeric)::float AS days
       FROM hr.records r JOIN hr.employees e ON e.id = r.owner_employee_id WHERE r.kind = 'leave_request' AND r.status = 'approved'
       AND (r.data->>'from_date')::date >= date_trunc('month', current_date) - interval '5 months' AND (${teamClause}) GROUP BY 1 ORDER BY 1`
    )
    out.absence = absence.rows
  }
  if (seesAll) {
    const dept = await db.query(
      `SELECT coalesce(d.name, 'Unassigned') AS name, count(*)::int AS value FROM hr.employees e LEFT JOIN hr.departments d ON d.id = e.department_id WHERE e.status <> 'terminated' GROUP BY 1 ORDER BY 2 DESC`
    )
    out.departments = dept.rows
    const turn = await db.query(
      `SELECT (SELECT count(*)::int FROM hr.records WHERE kind = 'termination' AND status = 'approved' AND updated_at > now() - interval '12 months')
            + (SELECT count(*)::int FROM hr.records WHERE kind = 'resignation' AND status = 'approved' AND updated_at > now() - interval '12 months') AS leavers,
              (SELECT count(*)::int FROM hr.employees WHERE status <> 'terminated') AS headcount`
    )
    out.turnover = {
      leavers: turn.rows[0].leavers,
      headcount: turn.rows[0].headcount,
      rate: turn.rows[0].headcount
        ? Math.round((turn.rows[0].leavers / turn.rows[0].headcount) * 1000) /
          10
        : 0,
    }
    const status = await db.query(
      'SELECT status, count(*)::int AS value FROM hr.employees GROUP BY 1 ORDER BY 2 DESC'
    )
    out.by_status = status.rows
  }
  if (PAYFIN.includes(session.role)) {
    const pay = await db.query(
      "SELECT id, status, data->>'name' AS name, data->>'totals' AS totals FROM hr.records WHERE kind = 'payroll_period' ORDER BY data->>'starts_on' DESC LIMIT 6"
    )
    out.payroll = pay.rows.map((r) => ({
      id: r.id,
      name: r.name,
      status: r.status,
      totals: r.totals ? JSON.parse(r.totals) : null,
    }))
  }
  if (employee)
    out.leave_balances = await leaveBalance(
      db,
      employee.id,
      new Date().getUTCFullYear()
    )
  // pending approvals across all approvable kinds
  const pending = []
  for (const kind of [
    'leave_request',
    'expense_claim',
    'mileage_claim',
    'timesheet',
    'attendance_correction',
    'attendance_entry',
    'resignation',
    'enrolment',
    'payroll_period',
    'hr_request',
  ]) {
    const { allowedActions } = await import('./records.mjs')
    const resource = resourceFor(kind)
    const values = []
    const scope = await readScope(db, session, resource, values)
    const { rows } = await db.query(
      `SELECT r.id, r.status, r.owner_employee_id, r.history FROM hr.records r WHERE ${scope} AND r.kind = $${values.push(kind)} AND r.status IN ('submitted','pending','requested','in_review') LIMIT 100`,
      values
    )
    let count = 0
    for (const row of rows) {
      const a = await allowedActions(db, session, resource, row)
      if (a.some((x) => ['approved', 'rejected'].includes(x.to))) count += 1
    }
    if (count) pending.push({ kind, label: resource.plural, count })
  }
  out.pending_approvals = pending
  const unread = await db.query(
    'SELECT count(*)::int AS n FROM hr.notifications WHERE user_id = $1 AND read_at IS NULL',
    [session.user_id]
  )
  out.unread = unread.rows[0].n
  return out
}

const REPORTS = {
  headcount: {
    roles: HR,
    sql: `SELECT coalesce(d.name,'Unassigned') AS department, e.status, count(*)::int AS employees FROM hr.employees e LEFT JOIN hr.departments d ON d.id = e.department_id GROUP BY 1,2 ORDER BY 1,2`,
  },
  departments: {
    roles: HR,
    sql: `SELECT coalesce(d.name,'Unassigned') AS department, count(*)::int AS employees, round(avg(extract(year from age(current_date, e.hire_date)))::numeric,1)::float AS avg_tenure_years FROM hr.employees e LEFT JOIN hr.departments d ON d.id = e.department_id WHERE e.status <> 'terminated' GROUP BY 1 ORDER BY 2 DESC`,
  },
  recruitment: {
    roles: REC,
    sql: `SELECT coalesce(o.data->>'title','(opening removed)') AS opening, a.status AS stage, count(*)::int AS applications FROM hr.records a LEFT JOIN hr.records o ON o.id::text = a.data->>'opening' WHERE a.kind = 'application' GROUP BY 1,2 ORDER BY 1,2`,
  },
  attendance: {
    roles: HR,
    team: true,
    sql: `SELECT e.first_name || ' ' || e.last_name AS employee, count(*)::int AS days,
      round(sum(extract(epoch from ((r.data->>'clock_out')::timestamptz - (r.data->>'clock_in')::timestamptz))/3600 - coalesce((r.data->>'break_minutes')::numeric,0)/60)::numeric,1)::float AS hours,
      round(sum(greatest(0, extract(epoch from ((r.data->>'clock_out')::timestamptz - (r.data->>'clock_in')::timestamptz))/3600 - coalesce((r.data->>'break_minutes')::numeric,0)/60 - 8))::numeric,1)::float AS overtime_hours,
      count(*) FILTER (WHERE (r.data->>'clock_in')::timestamptz::time > time '09:15')::int AS late_arrivals
      FROM hr.records r JOIN hr.employees e ON e.id = r.owner_employee_id WHERE r.kind = 'attendance_entry' AND r.data->>'clock_out' IS NOT NULL AND r.data->>'work_date' BETWEEN $1 AND $2 AND {team} GROUP BY 1 ORDER BY 1`,
    dates: true,
  },
  absence: {
    roles: HR,
    team: true,
    sql: `SELECT e.first_name || ' ' || e.last_name AS employee, t.data->>'name' AS leave_type, sum((r.data->>'days')::numeric)::float AS days, count(*)::int AS requests
      FROM hr.records r JOIN hr.employees e ON e.id = r.owner_employee_id LEFT JOIN hr.records t ON t.id::text = r.data->>'leave_type'
      WHERE r.kind = 'leave_request' AND r.status = 'approved' AND r.data->>'from_date' BETWEEN $1 AND $2 AND {team} GROUP BY 1,2 ORDER BY 1,2`,
    dates: true,
  },
  leave: {
    roles: HR,
    team: true,
    sql: `SELECT e.first_name || ' ' || e.last_name AS employee, t.data->>'name' AS leave_type, r.status, r.data->>'from_date' AS from_date, r.data->>'to_date' AS to_date, (r.data->>'days')::float AS days
      FROM hr.records r JOIN hr.employees e ON e.id = r.owner_employee_id LEFT JOIN hr.records t ON t.id::text = r.data->>'leave_type'
      WHERE r.kind = 'leave_request' AND r.data->>'from_date' BETWEEN $1 AND $2 AND {team} ORDER BY r.data->>'from_date'`,
    dates: true,
  },
  turnover: {
    roles: HR,
    sql: `SELECT to_char(date_trunc('year', r.updated_at), 'YYYY') AS year, r.kind AS type, count(*)::int AS leavers FROM hr.records r WHERE r.kind IN ('resignation','termination') AND r.status = 'approved' GROUP BY 1,2 ORDER BY 1,2`,
  },
  payroll: {
    roles: PAYFIN,
    sensitive: true,
    sql: `SELECT p.data->>'name' AS period, p.status, (p.data->>'totals')::jsonb->>'entries' AS entries, (p.data->>'totals')::jsonb->>'gross' AS gross, (p.data->>'totals')::jsonb->>'deductions' AS deductions, (p.data->>'totals')::jsonb->>'net' AS net, (p.data->>'totals')::jsonb->>'employer_cost' AS employer_cost, (p.data->>'totals')::jsonb->>'statutory' AS statutory FROM hr.records p WHERE p.kind = 'payroll_period' AND p.data->>'totals' IS NOT NULL ORDER BY p.data->>'starts_on' DESC`,
  },
  salary: {
    roles: ROLE_GROUPS.PAY,
    sensitive: true,
    sql: `SELECT coalesce(d.name,'Unassigned') AS department, count(*)::int AS employees, round(avg((c.data->>'base_salary')::numeric),2)::float AS avg_base, min((c.data->>'base_salary')::numeric)::float AS min_base, max((c.data->>'base_salary')::numeric)::float AS max_base
      FROM hr.records c JOIN hr.employees e ON e.id = c.owner_employee_id LEFT JOIN hr.departments d ON d.id = e.department_id WHERE c.kind = 'compensation' AND c.data->>'effective_from' = (SELECT max(x.data->>'effective_from') FROM hr.records x WHERE x.kind = 'compensation' AND x.owner_employee_id = c.owner_employee_id) GROUP BY 1 ORDER BY 1`,
  },
  training: {
    roles: HR,
    sql: `SELECT coalesce(c.data->>'title','(removed)') AS course, en.status, count(*)::int AS enrolments FROM hr.records en LEFT JOIN hr.records s ON s.id::text = en.data->>'session' LEFT JOIN hr.records c ON c.id::text = s.data->>'course' WHERE en.kind = 'enrolment' GROUP BY 1,2 ORDER BY 1,2`,
  },
  expenses: {
    roles: [...HR, 'finance_manager'],
    sensitive: true,
    sql: `SELECT coalesce(c.data->>'name','Uncategorised') AS category, c.data->>'gl_code' AS gl_code, r.status, count(*)::int AS claims, sum((r.data->>'amount')::numeric)::float AS total FROM hr.records r LEFT JOIN hr.records c ON c.id::text = r.data->>'category' WHERE r.kind = 'expense_claim' AND r.data->>'expense_date' BETWEEN $1 AND $2 GROUP BY 1,2,3 ORDER BY 1,3`,
    dates: true,
  },
  accounting_export: {
    roles: [...ROLE_GROUPS.ADM, 'finance_manager'],
    sensitive: true,
    sql: `SELECT r.data->>'expense_date' AS date, e.first_name || ' ' || e.last_name AS employee, c.data->>'gl_code' AS gl_code, c.data->>'name' AS category, (r.data->>'amount')::float AS amount, r.data->>'currency' AS currency, r.data->>'merchant' AS merchant, r.status
      FROM hr.records r JOIN hr.employees e ON e.id = r.owner_employee_id LEFT JOIN hr.records c ON c.id::text = r.data->>'category' WHERE r.kind = 'expense_claim' AND r.status IN ('approved','reimbursed') AND r.data->>'expense_date' BETWEEN $1 AND $2 ORDER BY 1`,
    dates: true,
  },
}
/** Names of the reports this role may open (managers get team-scoped ones). */
export function availableReports(session) {
  return Object.entries(REPORTS)
    .filter(
      ([, def]) =>
        def.roles.includes(session.role) ||
        (def.team && session.role === 'department_manager')
    )
    .map(([name]) => name)
}

export async function report(db, session, name, parameters) {
  const def = REPORTS[name]
  if (!def) throw new HttpError(404, 'Unknown report')
  const employee = await me(db, session)
  const teamOnly = def.team && session.role === 'department_manager' && employee
  if (!def.roles.includes(session.role) && !teamOnly)
    throw new HttpError(403, 'You do not have permission to view this report')
  const input = validate(
    z.object({
      from: z.iso.date().default('2000-01-01'),
      to: z.iso.date().default('2999-12-31'),
    }),
    Object.fromEntries(parameters)
  )
  const values = def.dates ? [input.from, input.to] : []
  let sql = def.sql
  if (def.team)
    sql = sql.replace(
      '{team}',
      teamOnly ? `e.manager_id = $${values.push(employee.id)}` : 'TRUE'
    )
  const { rows, fields } = await db.query(sql, values)
  if (def.sensitive) await audit(db, session, `report.${name}`, session.user_id)
  return { name, columns: fields.map((f) => f.name), rows }
}
export { num }
