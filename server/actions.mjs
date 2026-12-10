import { z } from 'zod'
import { ROLE_GROUPS } from '../shared/resources.mjs'
import { HttpError, validate } from './http.mjs'
import { runPayroll } from './payroll.mjs'
import { audit, leaveBalance, me } from './records.mjs'

const { HR, HRM, REC } = ROLE_GROUPS
const need = (list, role) => {
  if (!list.includes(role))
    throw new HttpError(403, 'You do not have permission for this action')
}
const insert = (db, s, kind, owner, status, data) =>
  db.query(
    `INSERT INTO hr.records (tenant_id, company_id, kind, owner_employee_id, status, data, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
    [s.tenant_id, s.company_id, kind, owner, status, data, s.user_id]
  )
const plus = (date, days) => {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}
const today = () => new Date().toISOString().slice(0, 10)

export async function clock(db, session, body) {
  const input = validate(
    z.strictObject({
      action: z.enum(['in', 'out', 'break_start', 'break_end']),
      location: z.string().max(100).optional(),
    }),
    body
  )
  const employee = await me(db, session)
  if (!employee)
    throw new HttpError(400, 'Your account is not linked to an employee record')
  const open = (
    await db.query(
      `SELECT id, data FROM hr.records WHERE kind = 'attendance_entry' AND owner_employee_id = $1 AND status = 'open'
     AND data->>'clock_out' IS NULL ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
      [employee.id]
    )
  ).rows[0]
  const now = new Date().toISOString()
  if (input.action === 'in') {
    if (open) throw new HttpError(409, 'You are already clocked in')
    const data = {
      employee: employee.id,
      work_date: today(),
      clock_in: now,
      source: 'web_clock',
      break_minutes: 0,
    }
    if (input.location) data.location = input.location
    const { rows } = await insert(
      db,
      session,
      'attendance_entry',
      employee.id,
      'open',
      data
    )
    await audit(db, session, 'attendance.clock_in', rows[0].id)
    return { id: rows[0].id, at: now }
  }
  if (!open) throw new HttpError(409, 'You are not clocked in')
  if (input.action === 'break_start') {
    if (open.data.break_started_at)
      throw new HttpError(409, 'Break already started')
    await db.query(
      'UPDATE hr.records SET data = data || $1::jsonb, revision = revision + 1 WHERE id = $2',
      [{ break_started_at: now }, open.id]
    )
  } else if (input.action === 'break_end') {
    if (!open.data.break_started_at)
      throw new HttpError(409, 'No break in progress')
    const minutes = Math.round(
      (Date.now() - Date.parse(open.data.break_started_at)) / 60000
    )
    await db.query(
      "UPDATE hr.records SET data = (data - 'break_started_at') || $1::jsonb, revision = revision + 1 WHERE id = $2",
      [
        { break_minutes: Number(open.data.break_minutes ?? 0) + minutes },
        open.id,
      ]
    )
  } else {
    await db.query(
      "UPDATE hr.records SET status = 'pending', data = (data - 'break_started_at') || $1::jsonb, revision = revision + 1, updated_at = now() WHERE id = $2",
      [{ clock_out: now }, open.id]
    )
    await audit(db, session, 'attendance.clock_out', open.id)
  }
  return { id: open.id, at: now }
}

export async function clockState(db, session) {
  const employee = await me(db, session)
  if (!employee) return { linked: false }
  const open = (
    await db.query(
      `SELECT id, data FROM hr.records WHERE kind = 'attendance_entry' AND owner_employee_id = $1 AND status = 'open' AND data->>'clock_out' IS NULL
     ORDER BY created_at DESC LIMIT 1`,
      [employee.id]
    )
  ).rows[0]
  return {
    linked: true,
    open: open
      ? {
          id: open.id,
          clock_in: open.data.clock_in,
          break_started_at: open.data.break_started_at ?? null,
          break_minutes: open.data.break_minutes ?? 0,
        }
      : null,
  }
}

const ONBOARDING = [
  ['Collect ID document and tax code', 'documents', 3],
  ['Sign employment contract', 'documents', 1],
  ['Collect bank details', 'documents', 7],
  ['Assign laptop and phone', 'equipment', 1],
  ['Create email and system accounts', 'accounts', 1],
  ['Complete compliance training', 'training', 14],
  ['Probation review meeting', 'probation', 90],
]
const OFFBOARDING = [
  ['Return laptop, phone and badge', 'asset_return', 0],
  ['Revoke accounts and access', 'accounts', 0],
  ['Hold exit interview', 'exit', -3],
  ['Knowledge handover', 'other', -7],
  ['Final payroll and leave payout check', 'other', 0],
]

export async function startProcess(db, session, body) {
  need(HR, session.role)
  const input = validate(
    z.strictObject({
      employee_id: z.uuid(),
      process: z.enum(['onboarding', 'offboarding']),
      reference_date: z.iso.date().optional(),
    }),
    body
  )
  const exists = await db.query(
    'SELECT hire_date::text FROM hr.employees WHERE id = $1',
    [input.employee_id]
  )
  if (!exists.rowCount) throw new HttpError(404, 'Employee not found')
  const base =
    input.reference_date ??
    (input.process === 'onboarding' ? exists.rows[0].hire_date : today())
  const dup = await db.query(
    "SELECT 1 FROM hr.records WHERE kind = 'checklist_task' AND owner_employee_id = $1 AND data->>'process' = $2 AND status <> 'done'",
    [input.employee_id, input.process]
  )
  if (dup.rowCount)
    throw new HttpError(
      409,
      `An open ${input.process} checklist already exists for this employee`
    )
  for (const [title, category, offset] of input.process === 'onboarding'
    ? ONBOARDING
    : OFFBOARDING) {
    await insert(db, session, 'checklist_task', input.employee_id, 'todo', {
      title,
      employee: input.employee_id,
      process: input.process,
      category,
      due_on: plus(base, offset),
    })
  }
  if (input.process === 'onboarding')
    await db.query(
      "UPDATE hr.employees SET status = 'onboarding', revision = revision + 1 WHERE id = $1 AND status = 'active'",
      [input.employee_id]
    )
  await audit(db, session, `${input.process}.started`, input.employee_id)
  return {
    created: (input.process === 'onboarding' ? ONBOARDING : OFFBOARDING).length,
  }
}

export async function hire(db, session, body) {
  need(REC, session.role)
  need(HRM, session.role)
  const input = validate(
    z.strictObject({
      application_id: z.uuid(),
      work_email: z.string().trim().toLowerCase().pipe(z.email()),
      hire_date: z.iso.date(),
    }),
    body
  )
  const app = (
    await db.query(
      "SELECT id, status, data FROM hr.records WHERE id = $1 AND kind = 'application' FOR UPDATE",
      [input.application_id]
    )
  ).rows[0]
  if (!app) throw new HttpError(404, 'Application not found')
  if (app.status !== 'offer')
    throw new HttpError(
      409,
      'Move the application to the offer stage before hiring'
    )
  const candidate = (
    await db.query('SELECT data FROM hr.records WHERE id = $1', [
      app.data.candidate,
    ])
  ).rows[0].data
  const opening = (
    await db.query('SELECT data FROM hr.records WHERE id = $1', [
      app.data.opening,
    ])
  ).rows[0].data
  const [first, ...rest] = candidate.name.trim().split(/\s+/)
  const dept = opening.department
    ? ((
        await db.query('SELECT id FROM hr.departments WHERE name = $1', [
          opening.department,
        ])
      ).rows[0]?.id ?? null)
    : null
  const {
    rows: [employee],
  } = await db.query(
    `INSERT INTO hr.employees (tenant_id, company_id, first_name, last_name, work_email, job_title, hire_date, status, department_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,'onboarding',$8) RETURNING id`,
    [
      session.tenant_id,
      session.company_id,
      first,
      rest.join(' ') || first,
      input.work_email,
      opening.title,
      input.hire_date,
      dept,
    ]
  )
  await db.query(
    "UPDATE hr.records SET status = 'hired', history = history || $1::jsonb, revision = revision + 1 WHERE id = $2",
    [
      JSON.stringify([
        {
          at: new Date().toISOString(),
          by: session.email,
          role: session.role,
          to: 'hired',
          note: 'Converted to employee',
        },
      ]),
      app.id,
    ]
  )
  await insert(db, session, 'employee_detail', employee.id, null, {
    phone: candidate.phone,
    personal_email: candidate.email,
  })
  await startProcess(db, session, {
    employee_id: employee.id,
    process: 'onboarding',
  })
  await audit(db, session, 'candidate.hired', employee.id)
  return { employee_id: employee.id }
}

export async function accrueLeave(db, session, body) {
  need(HRM, session.role)
  const { year } = validate(
    z.strictObject({ year: z.number().int().min(2000).max(2100) }),
    body
  )
  const types = (
    await db.query("SELECT id, data FROM hr.records WHERE kind = 'leave_type'")
  ).rows
  const employees = (
    await db.query(
      "SELECT id FROM hr.employees WHERE status IN ('active','probation','onboarding','on_leave','notice_period')"
    )
  ).rows
  const now = new Date()
  const months =
    year < now.getUTCFullYear()
      ? 12
      : year > now.getUTCFullYear()
        ? 0
        : now.getUTCMonth() + 1
  let created = 0
  for (const t of types) {
    const annual = Number(t.data.annual_days ?? 0)
    if (!annual || t.data.accrual === 'none' || !t.data.accrual) continue
    const grant =
      Math.round(
        (t.data.accrual === 'monthly' ? (annual * months) / 12 : annual) * 100
      ) / 100
    for (const e of employees) {
      await db.query(
        "DELETE FROM hr.records WHERE kind = 'leave_allocation' AND owner_employee_id = $1 AND data->>'leave_type' = $2 AND (data->>'year')::int = $3 AND data->>'source' IN ('accrual','carry_forward')",
        [e.id, t.id, year]
      )
      await insert(db, session, 'leave_allocation', e.id, null, {
        employee: e.id,
        leave_type: t.id,
        year,
        days: grant,
        source: 'accrual',
      })
      created += 1
      const cap = Number(t.data.carry_forward_max ?? 0)
      if (cap > 0) {
        const prev = (await leaveBalance(db, e.id, year - 1)).find(
          (b) => b.id === t.id
        )
        const carry = Math.min(cap, Math.max(0, prev?.available ?? 0))
        if (carry > 0)
          await insert(db, session, 'leave_allocation', e.id, null, {
            employee: e.id,
            leave_type: t.id,
            year,
            days: carry,
            source: 'carry_forward',
          })
      }
    }
  }
  await audit(db, session, 'leave.accrued', session.user_id, String(year))
  return { allocations: created }
}

/** Idempotent reminder generation; also run by the background worker. */
export async function reminders(db, session) {
  const recipients = (
    await db.query('SELECT user_id FROM hr.memberships WHERE role = ANY($1)', [
      ['hr_manager', 'company_administrator'],
    ])
  ).rows.map((r) => r.user_id)
  let created = 0
  const push = async (userIds, key, title, body, category) => {
    for (const userId of userIds) {
      const r = await db.query(
        `INSERT INTO hr.notifications (tenant_id, company_id, user_id, title, body, category, dedupe_key)
         VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING`,
        [
          session.tenant_id,
          session.company_id,
          userId,
          title,
          body,
          category,
          key,
        ]
      )
      if (r.rowCount) {
        created += 1
        await db.query(
          'INSERT INTO hr.email_outbox (tenant_id, company_id, user_id, subject, body) VALUES ($1,$2,$3,$4,$5)',
          [session.tenant_id, session.company_id, userId, title, body]
        )
      }
    }
  }
  const ownerUsers = async (employeeId) =>
    (
      await db.query(
        'SELECT user_id FROM hr.employees WHERE id = $1 AND user_id IS NOT NULL',
        [employeeId]
      )
    ).rows.map((r) => r.user_id)
  const contracts = await db.query(
    "SELECT c.id, c.reference, c.ends_on::text, e.first_name || ' ' || e.last_name AS name FROM hr.contracts c JOIN hr.employees e ON e.id = c.employee_id WHERE c.ends_on BETWEEN current_date AND current_date + 30"
  )
  for (const c of contracts.rows)
    await push(
      recipients,
      `contract:${c.id}`,
      'Contract expiring',
      `${c.name} · ${c.reference} ends ${c.ends_on}`,
      'reminder'
    )
  const probation = await db.query(
    "SELECT owner_employee_id, data->>'probation_end' AS d FROM hr.records WHERE kind = 'employee_detail' AND data->>'probation_end' BETWEEN to_char(current_date,'YYYY-MM-DD') AND to_char(current_date + 14,'YYYY-MM-DD')"
  )
  for (const p of probation.rows)
    await push(
      recipients,
      `probation:${p.owner_employee_id}:${p.d}`,
      'Probation ending soon',
      `Probation ends ${p.d}`,
      'reminder'
    )
  const docs = await db.query(
    "SELECT id, owner_employee_id, data FROM hr.records WHERE kind IN ('document','certification') AND data->>'expires_on' BETWEEN to_char(current_date,'YYYY-MM-DD') AND to_char(current_date + 30,'YYYY-MM-DD') AND coalesce(status,'active') <> 'archived'"
  )
  for (const d of docs.rows)
    await push(
      [...recipients, ...(await ownerUsers(d.owner_employee_id))],
      `expiry:${d.id}`,
      'Document or certification expiring',
      `${d.data.title ?? d.data.name} expires ${d.data.expires_on}`,
      'reminder'
    )
  const birthdays = await db.query(
    "SELECT owner_employee_id, e.first_name || ' ' || e.last_name AS name FROM hr.records r JOIN hr.employees e ON e.id = r.owner_employee_id WHERE kind = 'employee_detail' AND substr(r.data->>'birth_date', 6) = to_char(current_date, 'MM-DD')"
  )
  for (const b of birthdays.rows)
    await push(
      recipients,
      `birthday:${b.owner_employee_id}:${today()}`,
      'Birthday today',
      `${b.name}`,
      'birthday'
    )
  return { created }
}

/** GDPR retention: remove unsuccessful candidate data after 24 months. */
export async function retention(db, session) {
  need(HRM, session.role)
  const { rowCount } = await db.query(
    `DELETE FROM hr.records c WHERE kind = 'candidate' AND created_at < now() - interval '24 months'
     AND NOT EXISTS (SELECT 1 FROM hr.records a WHERE a.kind = 'application' AND a.data->>'candidate' = c.id::text AND a.status = 'hired')`
  )
  await audit(
    db,
    session,
    'retention.candidates_purged',
    session.user_id,
    String(rowCount)
  )
  return { purged: rowCount }
}

export const actions = {
  'payroll-run': (db, s, b) => runPayroll(db, s, b),
  clock,
  'start-process': startProcess,
  hire,
  'accrue-leave': accrueLeave,
  reminders: async (db, s) => {
    need(HRM, s.role)
    return reminders(db, s)
  },
  retention,
}
