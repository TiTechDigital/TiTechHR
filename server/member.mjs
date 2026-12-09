import { z } from 'zod'
import { database, transaction } from './db.mjs'
import { hashPassword } from './password.mjs'

const options = z
  .object({
    HR_TENANT_SLUG: z.string().regex(/^[a-z0-9][a-z0-9-]{0,62}$/),
    HR_COMPANY_SLUG: z.string().regex(/^[a-z0-9][a-z0-9-]{0,62}$/),
    HR_MEMBER_EMAIL: z.string().trim().toLowerCase().pipe(z.email().max(254)),
    HR_MEMBER_PASSWORD: z.string().min(14).max(256).optional(),
    HR_MEMBER_ROLE: z.enum([
      'super_administrator',
      'company_administrator',
      'hr_manager',
      'hr_employee',
      'payroll_manager',
      'finance_manager',
      'department_manager',
      'employee',
      'recruiter',
    ]),
    HR_EMPLOYEE_ID: z.uuid().optional(),
    HR_MANAGER_ID: z.uuid().optional(),
  })
  .safeParse(process.env)

if (!options.success) {
  throw new Error(
    `Invalid or missing membership variables: ${options.error.issues.map((issue) => issue.path.join('.')).join(', ')}`
  )
}

const input = options.data
if (
  ['employee', 'department_manager'].includes(input.HR_MEMBER_ROLE) &&
  !input.HR_EMPLOYEE_ID
) {
  throw new Error(
    'Provide HR_EMPLOYEE_ID for employees and department managers'
  )
}
if (input.HR_MANAGER_ID && !input.HR_EMPLOYEE_ID) {
  throw new Error('Provide HR_EMPLOYEE_ID when setting a reporting manager')
}

const pool = database(process.env.DATABASE_ADMIN_URL)
try {
  const {
    rows: [scope],
  } = await pool.query(
    `SELECT c.id AS company_id, c.tenant_id FROM hr.companies c
       JOIN hr.tenants t ON t.id = c.tenant_id WHERE t.slug = $1 AND c.slug = $2`,
    [input.HR_TENANT_SLUG, input.HR_COMPANY_SLUG]
  )
  if (!scope) throw new Error('Company was not found')
  const password = input.HR_MEMBER_PASSWORD
  const hash = password ? await hashPassword(password) : null

  await transaction(pool, scope, async (db) => {
    await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
      scope.company_id,
    ])
    const {
      rows: [existing],
    } = await db.query(
      'SELECT id, disabled_at FROM hr.users WHERE email = $1',
      [input.HR_MEMBER_EMAIL]
    )
    if (existing?.disabled_at) throw new Error('This user account is disabled')
    if (existing && password)
      throw new Error(
        'Omit HR_MEMBER_PASSWORD when granting an existing account company access'
      )
    if (!existing && !password)
      throw new Error(
        'Provide HR_MEMBER_PASSWORD when provisioning a new account'
      )
    const user =
      existing ??
      (
        await db.query(
          'INSERT INTO hr.users (email, password_hash) VALUES ($1,$2) RETURNING id',
          [input.HR_MEMBER_EMAIL, hash]
        )
      ).rows[0]
    await db.query(
      'INSERT INTO hr.memberships (tenant_id, company_id, user_id, role) VALUES ($1,$2,$3,$4)',
      [scope.tenant_id, scope.company_id, user.id, input.HR_MEMBER_ROLE]
    )
    if (!input.HR_EMPLOYEE_ID) return
    if (input.HR_MANAGER_ID) {
      const {
        rows: [manager],
      } = await db.query(
        `WITH RECURSIVE ancestry AS (
           SELECT id, manager_id FROM hr.employees
           WHERE tenant_id = $1 AND company_id = $2 AND id = $3
           UNION
           SELECT e.id, e.manager_id FROM hr.employees e JOIN ancestry a ON e.id = a.manager_id
           WHERE e.tenant_id = $1 AND e.company_id = $2
         )
         SELECT count(*)::int AS depth, bool_or(id = $4) AS cycle FROM ancestry`,
        [
          scope.tenant_id,
          scope.company_id,
          input.HR_MANAGER_ID,
          input.HR_EMPLOYEE_ID,
        ]
      )
      if (!manager.depth || manager.cycle)
        throw new Error(
          'Choose a reporting manager in the same company outside the employee reporting chain'
        )
    }
    const updated = await db.query(
      `UPDATE hr.employees SET user_id = $1, manager_id = COALESCE($2, manager_id), revision = revision + 1
       WHERE tenant_id = $3 AND company_id = $4 AND id = $5 AND user_id IS NULL`,
      [
        user.id,
        input.HR_MANAGER_ID ?? null,
        scope.tenant_id,
        scope.company_id,
        input.HR_EMPLOYEE_ID,
      ]
    )
    if (!updated.rowCount)
      throw new Error(
        'Employee does not exist in this company or already has an account'
      )
  })
  console.log('Company membership provisioned')
} finally {
  await pool.end()
}
