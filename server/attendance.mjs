import { z } from 'zod'
import { audit } from './audit.mjs'
import { HttpError, validate } from './http.mjs'

const observers = new Set([
  'super_administrator',
  'company_administrator',
  'hr_manager',
  'hr_employee',
])

export function attendanceAccess(role) {
  return {
    attendance_team: observers.has(role) || role === 'department_manager',
  }
}

async function currentEmployee(db, userId, lock = false) {
  const {
    rows: [employee],
  } = await db.query(
    `SELECT id, status FROM hr.employees WHERE user_id = $1 ${lock ? 'FOR UPDATE' : ''}`,
    [userId]
  )
  return employee
}

async function openEntry(db, employeeId) {
  const {
    rows: [entry],
  } = await db.query(
    'SELECT id, started_at FROM hr.attendance_entries WHERE employee_id = $1 AND ended_at IS NULL',
    [employeeId]
  )
  return entry ?? null
}

async function list(db, session, employee, params, team) {
  if (team && !attendanceAccess(session.role).attendance_team) {
    throw new HttpError(
      403,
      'You do not have permission to view team attendance'
    )
  }
  const input = validate(
    z
      .object({
        page: z.coerce.number().int().min(1).max(10000).default(1),
        from: z.iso.date().optional(),
        through: z.iso.date().optional(),
      })
      .refine(
        ({ from, through }) => !from || !through || from <= through,
        'Order the date range from earliest to latest.'
      ),
    Object.fromEntries(params)
  )
  const { rows } = await db.query(
    `SELECT a.id, e.first_name, e.last_name, a.started_at, a.ended_at
     FROM hr.attendance_entries a JOIN hr.employees e ON e.id = a.employee_id
     WHERE (CASE WHEN $1::boolean THEN $2::boolean OR e.manager_id = $3::uuid ELSE e.id = $3::uuid END)
       AND ($4::date IS NULL OR a.started_at >= ($4::date::timestamp AT TIME ZONE $6))
       AND ($5::date IS NULL OR a.started_at < (($5::date + 1)::timestamp AT TIME ZONE $6))
     ORDER BY a.started_at DESC, a.id DESC LIMIT 26 OFFSET $7`,
    [
      team,
      observers.has(session.role),
      employee?.id ?? null,
      input.from ?? null,
      input.through ?? null,
      session.time_zone,
      (input.page - 1) * 25,
    ]
  )
  return {
    items: rows.slice(0, 25),
    has_next: rows.length > 25,
    ...(team
      ? {}
      : {
          linked: Boolean(employee),
          can_start: employee?.status === 'active',
          open_entry: employee ? await openEntry(db, employee.id) : null,
        }),
  }
}

export async function attendanceApi(db, session, method, path, params, body) {
  if (method === 'GET' && ['entries', 'team'].includes(path)) {
    const employee = await currentEmployee(db, session.user_id)
    return list(db, session, employee, params, path === 'team')
  }
  if (method === 'POST' && path === 'clock-in') {
    validate(z.strictObject({}), body)
    const employee = await currentEmployee(db, session.user_id, true)
    if (employee?.status !== 'active')
      throw new HttpError(403, 'Clock-in requires an active employee record')
    if (await openEntry(db, employee.id))
      throw new HttpError(409, 'You are already clocked in')
    const {
      rows: [entry],
    } = await db.query(
      'INSERT INTO hr.attendance_entries (tenant_id, company_id, employee_id) VALUES ($1,$2,$3) RETURNING id, started_at',
      [session.tenant_id, session.company_id, employee.id]
    )
    await audit(db, session, 'attendance.clocked_in', entry.id)
    return entry
  }
  if (method === 'POST' && path === 'clock-out') {
    const { entry_id } = validate(z.strictObject({ entry_id: z.uuid() }), body)
    const employee = await currentEmployee(db, session.user_id, true)
    if (!employee)
      throw new HttpError(403, 'Clock-out requires a linked employee record')
    const {
      rows: [entry],
    } = await db.query(
      `UPDATE hr.attendance_entries SET ended_at = greatest(started_at, clock_timestamp())
       WHERE id = $1 AND employee_id = $2 AND ended_at IS NULL RETURNING id, ended_at`,
      [entry_id, employee.id]
    )
    if (!entry)
      throw new HttpError(409, 'This entry is no longer open for your account')
    await audit(db, session, 'attendance.clocked_out', entry.id)
    return entry
  }
  throw new HttpError(404, 'Endpoint not found')
}
