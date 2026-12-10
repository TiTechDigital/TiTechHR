import { z } from 'zod'
import { ROLES, ROLE_GROUPS } from '../shared/resources.mjs'
import { HttpError, validate } from './http.mjs'
import { hashPassword } from './password.mjs'
import { audit } from './records.mjs'

const need = (session) => {
  if (!ROLE_GROUPS.ADM.includes(session.role))
    throw new HttpError(403, 'You do not have permission for this action')
}

export async function members(db, session) {
  need(session)
  const { rows } = await db.query(
    `SELECT u.id, u.email, m.role, u.disabled_at IS NOT NULL AS disabled, e.id AS employee_id, e.first_name || ' ' || e.last_name AS employee
     FROM hr.memberships m JOIN hr.users u ON u.id = m.user_id LEFT JOIN hr.employees e ON e.user_id = u.id
     WHERE m.company_id = $1 ORDER BY u.email`,
    [session.company_id]
  )
  return rows
}

export async function createMember(db, session, body) {
  need(session)
  const input = validate(
    z.strictObject({
      email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
      password: z.string().min(14).max(256),
      role: z.enum(ROLES),
      employee_id: z.uuid().nullable().optional(),
    }),
    body
  )
  if (
    input.role === 'super_administrator' &&
    session.role !== 'super_administrator'
  )
    throw new HttpError(403, 'Only a super administrator can grant that role')
  if (
    ['employee', 'department_manager'].includes(input.role) &&
    !input.employee_id
  )
    throw new HttpError(
      400,
      'Link employees and department managers to an employee record'
    )
  const existing = await db.query('SELECT id FROM hr.users WHERE email = $1', [
    input.email,
  ])
  if (existing.rowCount)
    throw new HttpError(
      409,
      'A user with this email already exists. Ask a platform operator to grant access.'
    )
  const {
    rows: [user],
  } = await db.query(
    'INSERT INTO hr.users (email, password_hash) VALUES ($1,$2) RETURNING id',
    [input.email, await hashPassword(input.password)]
  )
  await db.query(
    'INSERT INTO hr.memberships (tenant_id, company_id, user_id, role) VALUES ($1,$2,$3,$4)',
    [session.tenant_id, session.company_id, user.id, input.role]
  )
  if (input.employee_id) {
    const r = await db.query(
      'UPDATE hr.employees SET user_id = $1 WHERE id = $2 AND user_id IS NULL',
      [user.id, input.employee_id]
    )
    if (!r.rowCount)
      throw new HttpError(409, 'That employee is already linked to a user')
  }
  await audit(db, session, 'member.created', user.id, input.role)
  return { id: user.id }
}

export async function changeRole(db, session, userId, body) {
  need(session)
  const { role } = validate(z.strictObject({ role: z.enum(ROLES) }), body)
  if (userId === session.user_id)
    throw new HttpError(400, 'You cannot change your own role')
  if (role === 'super_administrator' && session.role !== 'super_administrator')
    throw new HttpError(403, 'Only a super administrator can grant that role')
  const r = await db.query(
    'UPDATE hr.memberships SET role = $1 WHERE user_id = $2 AND company_id = $3',
    [role, userId, session.company_id]
  )
  if (!r.rowCount) throw new HttpError(404, 'Member not found')
  await audit(db, session, 'member.role_changed', userId, role)
  return { ok: true }
}

export async function auditLog(db, session, parameters) {
  need(session)
  const page = Math.max(1, Number(parameters.get('page') ?? 1) || 1)
  const q = (parameters.get('q') ?? '').slice(0, 80)
  const { rows } = await db.query(
    `SELECT a.id, a.action, a.occurred_at, a.detail, u.email AS actor FROM hr.audit_events a JOIN hr.users u ON u.id = a.actor_id
     WHERE strpos(a.action, $1) > 0 ORDER BY a.id DESC LIMIT 50 OFFSET $2`,
    [q, (page - 1) * 50]
  )
  return rows
}
