import { z } from 'zod'
import { audit } from './audit.mjs'
import { HttpError, validate } from './http.mjs'

const administrators = new Set([
  'super_administrator',
  'company_administrator',
  'hr_manager',
])
const uuid = z.uuid()
const year = z.coerce.number().int().min(2000).max(2200)
const allocationSchema = z.strictObject({
  employee_id: uuid,
  type_id: uuid,
  year: z.number().int().min(2000).max(2200),
  days: z.number().int().min(0).max(366),
})
const requestSchema = z
  .strictObject({
    type_id: uuid,
    starts_on: z.iso.date(),
    ends_on: z.iso.date(),
  })
  .refine(
    ({ starts_on, ends_on }) =>
      starts_on <= ends_on && starts_on.slice(0, 4) === ends_on.slice(0, 4),
    'Choose an ordered date range within one calendar year.'
  )
const statuses = ['pending', 'approved', 'rejected', 'withdrawn']

export function leaveAccess(role) {
  const admin = administrators.has(role)
  return {
    leave_admin: admin,
    leave_review: admin || role === 'department_manager',
  }
}

function allow(condition) {
  if (!condition)
    throw new HttpError(403, 'You do not have permission for this action')
}

async function ownEmployee(db, session) {
  const {
    rows: [employee],
  } = await db.query('SELECT id, status FROM hr.employees WHERE user_id = $1', [
    session.user_id,
  ])
  return employee
}

async function lockEmployee(db, id) {
  const {
    rows: [employee],
  } = await db.query(
    'SELECT id, user_id, manager_id, status FROM hr.employees WHERE id = $1 FOR UPDATE',
    [id]
  )
  if (!employee) throw new HttpError(404, 'Employee not found')
  return employee
}

async function balances(db, employeeId, period) {
  const { rows } = await db.query(
    `SELECT t.id AS type_id, t.name, a.days AS allocated,
      coalesce(sum(r.days) FILTER (WHERE r.status = 'approved'), 0)::int AS approved,
      coalesce(sum(r.days) FILTER (WHERE r.status = 'pending'), 0)::int AS pending
    FROM hr.leave_allocations a JOIN hr.leave_types t ON t.id = a.type_id
    LEFT JOIN hr.leave_requests r ON r.employee_id = a.employee_id AND r.type_id = a.type_id
      AND r.company_id = a.company_id AND r.tenant_id = a.tenant_id AND r.year = a.year
    WHERE a.employee_id = $1 AND a.year = $2
    GROUP BY t.id, t.name, a.days ORDER BY t.name`,
    [employeeId, period]
  )
  return rows.map((row) => ({
    ...row,
    available: row.allocated - row.approved - row.pending,
  }))
}

async function requests(db, session, employee, params, review) {
  const input = validate(
    z.object({
      year,
      page: z.coerce.number().int().min(1).max(10000).default(1),
      status: z.enum(statuses).optional(),
    }),
    Object.fromEntries(params)
  )
  if (review) allow(leaveAccess(session.role).leave_review)
  if (!employee && !review) return { items: [], has_next: false }
  const { rows } = await db.query(
    `SELECT r.id, t.name AS type_name, e.first_name, e.last_name,
       r.starts_on::text, r.ends_on::text, r.days, r.status
     FROM hr.leave_requests r JOIN hr.employees e ON e.id = r.employee_id
     JOIN hr.leave_types t ON t.id = r.type_id
     WHERE r.year = $1 AND ($2::text IS NULL OR r.status = $2)
       AND CASE WHEN $3::boolean THEN
          e.user_id IS DISTINCT FROM $4::uuid AND ($5::boolean OR e.manager_id = $6::uuid)
       ELSE e.id = $6::uuid END
     ORDER BY r.submitted_at DESC, r.id DESC
     LIMIT 26 OFFSET $7`,
    [
      input.year,
      input.status ?? null,
      review,
      session.user_id,
      administrators.has(session.role),
      employee?.id ?? null,
      (input.page - 1) * 25,
    ]
  )
  return { items: rows.slice(0, 25), has_next: rows.length > 25 }
}

async function setAllocation(db, session, body) {
  allow(administrators.has(session.role))
  const input = validate(allocationSchema, body)
  await lockEmployee(db, input.employee_id)
  const { rowCount } = await db.query(
    'SELECT id FROM hr.leave_types WHERE id = $1',
    [input.type_id]
  )
  if (!rowCount) throw new HttpError(404, 'Leave type not found')
  const current = (await balances(db, input.employee_id, input.year)).find(
    (row) => row.type_id === input.type_id
  )
  if (current && input.days < current.approved + current.pending) {
    throw new HttpError(
      409,
      'Allocation cannot be lower than days already approved or reserved.'
    )
  }
  const {
    rows: [item],
  } = await db.query(
    `INSERT INTO hr.leave_allocations (tenant_id, company_id, employee_id, type_id, year, days)
     VALUES ($1,$2,$3,$4,$5,$6)
     ON CONFLICT (tenant_id, company_id, employee_id, type_id, year) DO UPDATE SET days = EXCLUDED.days
     RETURNING id`,
    [
      session.tenant_id,
      session.company_id,
      input.employee_id,
      input.type_id,
      input.year,
      input.days,
    ]
  )
  await audit(db, session, 'leave.allocation_saved', item.id)
  return item
}

async function submitRequest(db, session, employee, body) {
  allow(employee?.status === 'active')
  const input = validate(requestSchema, body)
  const period = validate(year, input.starts_on.slice(0, 4))
  const locked = await lockEmployee(db, employee.id)
  allow(locked.status === 'active' && locked.user_id === session.user_id)
  const balance = (await balances(db, employee.id, period)).find(
    (row) => row.type_id === input.type_id
  )
  const {
    rows: [{ days }],
  } = await db.query('SELECT $2::date - $1::date + 1 AS days', [
    input.starts_on,
    input.ends_on,
  ])
  if (!balance || balance.available < days)
    throw new HttpError(409, 'Insufficient available days for these dates.')
  const {
    rows: [item],
  } = await db.query(
    `INSERT INTO hr.leave_requests (tenant_id, company_id, employee_id, type_id, year, starts_on, ends_on)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
    [
      session.tenant_id,
      session.company_id,
      employee.id,
      input.type_id,
      period,
      input.starts_on,
      input.ends_on,
    ]
  )
  await audit(db, session, 'leave.submitted', item.id)
  return item
}

async function decide(db, session, employee, id, body) {
  const { status } = validate(
    z.strictObject({ status: z.enum(['approved', 'rejected', 'withdrawn']) }),
    body
  )
  const {
    rows: [request],
  } = await db.query(
    'SELECT employee_id FROM hr.leave_requests WHERE id = $1',
    [id]
  )
  if (!request) throw new HttpError(404, 'Leave request not found')
  const target = await lockEmployee(db, request.employee_id)
  const own = target.user_id === session.user_id
  if (status === 'withdrawn') allow(own)
  else
    allow(
      !own &&
        (administrators.has(session.role) ||
          (session.role === 'department_manager' &&
            employee &&
            target.manager_id === employee.id))
    )
  const { rowCount } = await db.query(
    `UPDATE hr.leave_requests SET status = $2, decided_by = $3, decided_at = now()
     WHERE id = $1 AND status = 'pending'`,
    [id, status, session.user_id]
  )
  if (!rowCount)
    throw new HttpError(409, 'This request has already been processed.')
  await audit(db, session, `leave.${status}`, id)
  return { id, status }
}

export async function leaveApi(db, session, method, path, params, body) {
  if (path === 'types') {
    allow(administrators.has(session.role))
    if (method === 'GET')
      return (
        await db.query('SELECT id, name FROM hr.leave_types ORDER BY name')
      ).rows
    if (method === 'POST') {
      const { name } = validate(
        z.strictObject({ name: z.string().trim().min(1).max(100) }),
        body
      )
      const {
        rows: [type],
      } = await db.query(
        'INSERT INTO hr.leave_types (tenant_id, company_id, name) VALUES ($1,$2,$3) RETURNING id, name',
        [session.tenant_id, session.company_id, name]
      )
      await audit(db, session, 'leave.type_created', type.id)
      return type
    }
  }
  if (path === 'allocations') {
    allow(administrators.has(session.role))
    if (method === 'POST') return setAllocation(db, session, body)
    if (method === 'GET') {
      return balances(
        db,
        validate(uuid, params.get('employee_id')),
        validate(year, params.get('year'))
      )
    }
  }
  const employee = await ownEmployee(db, session)
  if (method === 'GET' && path === 'balances') {
    const period = validate(year, params.get('year'))
    return {
      linked: Boolean(employee),
      can_request: employee?.status === 'active',
      balances: employee ? await balances(db, employee.id, period) : [],
    }
  }
  if (method === 'GET' && (path === 'requests' || path === 'review')) {
    return requests(db, session, employee, params, path === 'review')
  }
  if (method === 'POST' && path === 'requests')
    return submitRequest(db, session, employee, body)
  const decision = path.match(/^requests\/([^/]+)$/)
  if (method === 'PATCH' && decision)
    return decide(db, session, employee, validate(uuid, decision[1]), body)
  throw new HttpError(404, 'Endpoint not found')
}
