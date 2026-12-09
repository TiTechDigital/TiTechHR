import { z } from 'zod'
import { database, transaction } from './db.mjs'
import { hashPassword } from './password.mjs'

const config = z
  .object({
    HR_TENANT_SLUG: z.string().regex(/^[a-z0-9][a-z0-9-]{0,62}$/),
    HR_COMPANY_SLUG: z.string().regex(/^[a-z0-9][a-z0-9-]{0,62}$/),
    HR_COMPANY_NAME: z.string().trim().min(1).max(120),
    HR_COUNTRY: z.string().regex(/^[A-Z]{2}$/),
    HR_CURRENCY: z.string().regex(/^[A-Z]{3}$/),
    HR_TIME_ZONE: z
      .string()
      .refine(
        (value) =>
          Intl.supportedValuesOf('timeZone').includes(value) || value === 'UTC'
      ),
    HR_ADMIN_EMAIL: z.string().trim().toLowerCase().pipe(z.email()),
    HR_ADMIN_PASSWORD: z.string().min(14).max(256),
  })
  .safeParse(process.env)

if (!config.success) {
  throw new Error(
    `Invalid or missing bootstrap variables: ${config.error.issues.map((issue) => issue.path.join('.')).join(', ')}`
  )
}

const configValues = config.data
const pool = database(process.env.DATABASE_ADMIN_URL)
try {
  const hash = await hashPassword(configValues.HR_ADMIN_PASSWORD)
  await transaction(pool, null, async (db) => {
    const {
      rows: [tenant],
    } = await db.query(
      `INSERT INTO hr.tenants (slug, name) VALUES ($1, $2)
       ON CONFLICT (slug) DO UPDATE SET slug = EXCLUDED.slug RETURNING id`,
      [configValues.HR_TENANT_SLUG, configValues.HR_COMPANY_NAME]
    )
    const {
      rows: [company],
    } = await db.query(
      `INSERT INTO hr.companies (tenant_id, slug, name, country, currency, time_zone)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [
        tenant.id,
        configValues.HR_COMPANY_SLUG,
        configValues.HR_COMPANY_NAME,
        configValues.HR_COUNTRY,
        configValues.HR_CURRENCY,
        configValues.HR_TIME_ZONE,
      ]
    )
    const {
      rows: [user],
    } = await db.query(
      'INSERT INTO hr.users (email, password_hash) VALUES ($1, $2) RETURNING id',
      [configValues.HR_ADMIN_EMAIL, hash]
    )
    await db.query(
      "INSERT INTO hr.memberships VALUES ($1, $2, $3, 'company_administrator')",
      [tenant.id, company.id, user.id]
    )
  })
  console.log('Company administrator provisioned')
} finally {
  await pool.end()
}
