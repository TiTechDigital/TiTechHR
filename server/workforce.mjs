import { z } from 'zod'
import { HttpError, validate } from './http.mjs'
import { leaveAccess } from './leave.mjs'

const readers = new Set([
  'super_administrator',
  'company_administrator',
  'hr_manager',
  'hr_employee',
])
const contractManagers = new Set([
  'super_administrator',
  'company_administrator',
  'hr_manager',
])
const status = z.enum([
  'active',
  'inactive',
  'onboarding',
  'probation',
  'on_leave',
  'notice_period',
  'terminated',
])
const employeeInput = z.strictObject({
  first_name: z.string().trim().min(1).max(100),
  last_name: z.string().trim().min(1).max(100),
  work_email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  job_title: z.string().trim().min(1).max(120),
  hire_date: z.iso.date(),
  department_id: z.uuid().nullable(),
  manager_id: z.uuid().nullable().optional(),
  status,
})
const employeeUpdate = employeeInput.extend({
  revision: z.number().int().positive(),
})
const departmentInput = z.strictObject({
  name: z.string().trim().min(1).max(120),
})

export function access(role) {
  return {
    employee_read:
      readers.has(role) || ['employee', 'department_manager'].includes(role),
    employee_write: readers.has(role),
    contract_write: contractManagers.has(role),
    contract_read: contractManagers.has(role) || role === 'employee',
    department_write: contractManagers.has(role),
  }
}

function requirePermission(condition) {
  if (!condition)
    throw new HttpError(403, 'You do not have permission for this action')
}

function scope(session) {
  if (readers.has(session.role)) return { clause: 'TRUE', values: [] }
  const own = 'e.user_id = $1'
  const team =
    'e.manager_id IN (SELECT id FROM hr.employees WHERE user_id = $1)'
  return {
    clause: session.role === 'department_manager' ? `(${own} OR ${team})` : own,
    values: [session.user_id],
  }
}

export async function dashboard(db, session) {
  requirePermission(access(session.role).employee_read)
  const { clause, values } = scope(session)
  const {
    rows: [counts],
  } = await db.query(
    `SELECT count(*)::int AS total,
            count(*) FILTER (WHERE e.status = 'active')::int AS active,
            count(*) FILTER (WHERE e.status = 'inactive')::int AS inactive,
            count(*) FILTER (
              WHERE e.hire_date BETWEEN (now() AT TIME ZONE c.time_zone)::date - 29
                AND (now() AT TIME ZONE c.time_zone)::date
            )::int AS new_hires,
            count(*) FILTER (WHERE EXISTS (
              SELECT 1 FROM hr.attendance_entries a WHERE a.employee_id = e.id AND a.ended_at IS NULL
            ))::int AS clocked_in
     FROM hr.employees e JOIN hr.companies c ON c.id = e.company_id
     WHERE ${clause}`,
    values
  )
  if (leaveAccess(session.role).leave_review) {
    const {
      rows: [leave],
    } = await db.query(
      `SELECT count(*)::int AS pending_leave
       FROM hr.leave_requests r JOIN hr.employees e ON e.id = r.employee_id
       WHERE ${clause} AND r.status = 'pending' AND e.user_id IS DISTINCT FROM $1::uuid`,
      values.length ? values : [session.user_id]
    )
    Object.assign(counts, leave)
  }
  if (!access(session.role).contract_read) return counts
  const {
    rows: [contracts],
  } = await db.query(
    `SELECT count(*)::int AS expiring_contracts
     FROM hr.contracts ct JOIN hr.employees e ON e.id = ct.employee_id
     JOIN hr.companies c ON c.id = e.company_id
     WHERE ${clause} AND ct.ends_on BETWEEN (now() AT TIME ZONE c.time_zone)::date
       AND (now() AT TIME ZONE c.time_zone)::date + 30`,
    values
  )
  return { ...counts, ...contracts }
}

export async function employees(db, session, parameters) {
  requirePermission(access(session.role).employee_read)
  const input = validate(
    z.object({
      page: z.coerce.number().int().min(1).max(100_000).default(1),
      q: z.string().trim().max(120).default(''),
      status: status.optional(),
    }),
    Object.fromEntries(parameters)
  )
  const { clause, values } = scope(session)
  const queryIndex = values.push(input.q)
  const statusIndex = values.push(input.status ?? null)
  const where = `WHERE ${clause}
    AND strpos(lower(concat_ws(' ', e.first_name, e.last_name, e.work_email, e.job_title)), lower($${queryIndex})) > 0
    AND ($${statusIndex}::text IS NULL OR e.status = $${statusIndex})`
  const {
    rows: [count],
  } = await db.query(
    `SELECT count(*)::int AS total FROM hr.employees e ${where}`,
    values
  )
  const offset = values.push((input.page - 1) * 25)
  const { rows } = await db.query(
    `SELECT e.id, e.number, e.first_name, e.last_name, e.work_email, e.job_title,
            e.hire_date::text, e.status, e.revision, e.department_id, e.manager_id, d.name AS department
     FROM hr.employees e LEFT JOIN hr.departments d ON d.id = e.department_id
     ${where} ORDER BY e.last_name, e.first_name, e.id LIMIT 25 OFFSET $${offset}`,
    values
  )
  return { items: rows, total: count.total, page_size: 25 }
}

async function audit(db, session, action, resourceId, detail = null) {
  await db.query(
    `INSERT INTO hr.audit_events (tenant_id, company_id, actor_id, action, resource_id, detail)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      session.tenant_id,
      session.company_id,
      session.user_id,
      action,
      resourceId,
      detail,
    ]
  )
}

export async function saveEmployee(db, session, body, id) {
  requirePermission(access(session.role).employee_write)
  const input = id
    ? validate(employeeUpdate, body)
    : validate(employeeInput, body)
  const values = [
    input.first_name,
    input.last_name,
    input.work_email,
    input.job_title,
    input.hire_date,
    input.status,
    input.department_id,
    input.manager_id ?? null,
  ]
  if (id && input.manager_id === id)
    throw new HttpError(400, 'An employee cannot report to themselves')
  if (input.department_id) {
    const department = await db.query(
      'SELECT id FROM hr.departments WHERE id = $1',
      [input.department_id]
    )
    if (!department.rowCount)
      throw new HttpError(400, 'Choose a department in this company')
  }
  const result = id
    ? await db.query(
        `UPDATE hr.employees SET first_name = $1, last_name = $2, work_email = $3,
          job_title = $4, hire_date = $5, status = $6, department_id = $7, manager_id = CASE WHEN $11 THEN $8::uuid ELSE manager_id END,
          revision = revision + 1 WHERE id = $9 AND revision = $10 RETURNING id`,
        [...values, id, input.revision, input.manager_id !== undefined]
      )
    : await db.query(
        `INSERT INTO hr.employees (first_name, last_name, work_email, job_title,
          hire_date, status, department_id, manager_id, tenant_id, company_id)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
        [...values, session.tenant_id, session.company_id]
      )
  const employee = result.rows[0]
  if (!employee) {
    const existing = await db.query(
      'SELECT id FROM hr.employees WHERE id = $1',
      [id]
    )
    if (!existing.rowCount) throw new HttpError(404, 'Employee not found')
    throw new HttpError(
      409,
      'Employee changed. Reload the record before editing again.'
    )
  }
  await audit(
    db,
    session,
    id ? 'employee.updated' : 'employee.created',
    employee.id
  )
  return employee
}

export async function departments(db, session) {
  const permissions = access(session.role)
  requirePermission(permissions.employee_write || permissions.department_write)
  const { rows } = await db.query(
    'SELECT id, name FROM hr.departments ORDER BY name, id'
  )
  return rows
}

export async function createDepartment(db, session, body) {
  requirePermission(access(session.role).department_write)
  const { name } = validate(departmentInput, body)
  const {
    rows: [department],
  } = await db.query(
    'INSERT INTO hr.departments (tenant_id, company_id, name) VALUES ($1,$2,$3) RETURNING id, name',
    [session.tenant_id, session.company_id, name]
  )
  await audit(db, session, 'department.created', department.id)
  return department
}

export async function employeeProfile(db, session, id) {
  requirePermission(access(session.role).employee_read)
  const { clause, values } = scope(session)
  const idIndex = values.push(id)
  const {
    rows: [employee],
  } = await db.query(
    `SELECT e.id, e.number, e.first_name, e.last_name, e.work_email, e.job_title,
            e.hire_date::text, e.status, e.revision, e.department_id, e.manager_id, d.name AS department
     FROM hr.employees e LEFT JOIN hr.departments d ON d.id = e.department_id
     WHERE ${clause} AND e.id = $${idIndex}`,
    values
  )
  if (!employee) throw new HttpError(404, 'Employee not found')
  return employee
}

const contractInput = z
  .strictObject({
    reference: z.string().trim().min(1).max(120),
    kind: z.enum(['permanent', 'fixed_term', 'internship']),
    starts_on: z.iso.date(),
    ends_on: z.iso.date().nullable(),
  })
  .refine(
    ({ kind, starts_on, ends_on }) =>
      ends_on ? ends_on >= starts_on : kind === 'permanent',
    {
      path: ['ends_on'],
      message:
        'Enter an end date on or after the start date for time-limited contracts',
    }
  )

export async function employeeContracts(db, session, employeeId) {
  requirePermission(access(session.role).contract_read)
  await employeeProfile(db, session, employeeId)
  const { rows } = await db.query(
    `SELECT id, reference, kind, starts_on::text, ends_on::text, terminated_on::text, termination_reason
     FROM hr.contracts WHERE employee_id = $1 ORDER BY starts_on DESC`,
    [employeeId]
  )
  await audit(db, session, 'contracts.viewed', employeeId)
  return rows
}

export async function createContract(db, session, employeeId, body) {
  requirePermission(access(session.role).contract_write)
  const input = validate(contractInput, body)
  await employeeProfile(db, session, employeeId)
  const {
    rows: [contract],
  } = await db.query(
    `INSERT INTO hr.contracts (tenant_id, company_id, employee_id, reference, kind, starts_on, ends_on)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
    [
      session.tenant_id,
      session.company_id,
      employeeId,
      input.reference,
      input.kind,
      input.starts_on,
      input.ends_on,
    ]
  )
  await audit(db, session, 'contract.created', contract.id)
  return contract
}

const contractChange = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('amend'),
    reference: z.string().trim().min(1).max(120).optional(),
    kind: z.enum(['permanent', 'fixed_term', 'internship']).optional(),
    ends_on: z.iso.date().nullable().optional(),
  }),
  z.strictObject({
    action: z.literal('terminate'),
    terminated_on: z.iso.date(),
    reason: z.string().trim().min(1).max(500),
  }),
])

/** Amend a contract or terminate it early; both are audited. */
export async function changeContract(
  db,
  session,
  employeeId,
  contractId,
  body
) {
  requirePermission(access(session.role).contract_write)
  const input = validate(contractChange, body)
  await employeeProfile(db, session, employeeId)
  const {
    rows: [contract],
  } = await db.query(
    `SELECT id, reference, kind, starts_on::text, ends_on::text, terminated_on FROM hr.contracts
     WHERE id = $1 AND employee_id = $2 FOR UPDATE`,
    [contractId, employeeId]
  )
  if (!contract) throw new HttpError(404, 'Contract not found')
  if (contract.terminated_on)
    throw new HttpError(409, 'This contract has already been terminated')
  if (input.action === 'terminate') {
    if (input.terminated_on < contract.starts_on)
      throw new HttpError(
        400,
        'terminated_on: must be on or after the contract start date'
      )
    await db.query(
      `UPDATE hr.contracts SET terminated_on = $1, termination_reason = $2,
         ends_on = least($1::date, coalesce(ends_on, $1::date)) WHERE id = $3`,
      [input.terminated_on, input.reason, contractId]
    )
    await audit(db, session, 'contract.terminated', contractId, input.reason)
    return { id: contractId }
  }
  const kind = input.kind ?? contract.kind
  const endsOn = input.ends_on === undefined ? contract.ends_on : input.ends_on
  if (kind !== 'permanent' && !endsOn)
    throw new HttpError(400, 'ends_on: time-limited contracts need an end date')
  if (endsOn && endsOn < contract.starts_on)
    throw new HttpError(400, 'ends_on: must be on or after the start date')
  await db.query(
    'UPDATE hr.contracts SET reference = $1, kind = $2, ends_on = $3 WHERE id = $4',
    [input.reference ?? contract.reference, kind, endsOn, contractId]
  )
  await audit(db, session, 'contract.amended', contractId)
  return { id: contractId }
}
