import { z } from 'zod'
import { createHash, randomBytes } from 'node:crypto'
import { ROLE_GROUPS } from '../shared/resources.mjs'
import { currentTokenHash, hashToken, startSession } from './auth.mjs'
import { transaction } from './db.mjs'
import { HttpError, validate } from './http.mjs'
import { hashPassword, verifyPassword } from './password.mjs'
import { audit } from './records.mjs'
import { newSecret, open, otpauth, seal, verifyTotp } from './totp.mjs'

const password = z.string().min(14, 'Use at least 14 characters').max(256)
const code = z.string().regex(/^\d{6}$/, 'Enter the 6-digit code')

export async function changePassword(pool, session, request, body) {
  const input = validate(
    z.strictObject({
      current_password: z.string().min(1).max(256),
      new_password: password,
    }),
    body
  )
  const {
    rows: [user],
  } = await pool.query('SELECT password_hash FROM hr.users WHERE id = $1', [
    session.user_id,
  ])
  if (!(await verifyPassword(input.current_password, user.password_hash)))
    throw new HttpError(403, 'Current password is incorrect')
  if (input.current_password === input.new_password)
    throw new HttpError(400, 'Choose a different password')
  await pool.query(
    'UPDATE hr.users SET password_hash = $1, must_change_password = false WHERE id = $2',
    [await hashPassword(input.new_password), session.user_id]
  )
  // Sign out every other device.
  await pool.query(
    'DELETE FROM hr.sessions WHERE user_id = $1 AND token_hash <> $2',
    [session.user_id, currentTokenHash(request)]
  )
  return { ok: true }
}

export async function mfaSetup(pool, session) {
  const secret = newSecret()
  const sealed = seal(secret)
  await pool.query(
    'UPDATE hr.users SET totp_secret = $1, totp_enabled = false, totp_last_step = NULL WHERE id = $2 AND totp_enabled = false',
    [sealed, session.user_id]
  )
  const {
    rows: [u],
  } = await pool.query('SELECT totp_enabled FROM hr.users WHERE id = $1', [
    session.user_id,
  ])
  if (u.totp_enabled)
    throw new HttpError(409, 'Two-factor authentication is already enabled')
  return { secret, uri: otpauth(session.email, secret) }
}

export async function mfaEnable(pool, session, body) {
  const { code: value } = validate(z.strictObject({ code }), body)
  const {
    rows: [u],
  } = await pool.query(
    'SELECT totp_secret, totp_enabled FROM hr.users WHERE id = $1',
    [session.user_id]
  )
  if (!u.totp_secret || u.totp_enabled)
    throw new HttpError(409, 'Start the setup again')
  const step = verifyTotp(open(u.totp_secret), value, null)
  if (step === null)
    throw new HttpError(
      400,
      'That code is not valid. Check your device clock and try again.'
    )
  await pool.query(
    'UPDATE hr.users SET totp_enabled = true, totp_last_step = $1 WHERE id = $2',
    [step, session.user_id]
  )
  return { enabled: true }
}

export async function mfaDisable(pool, session, body) {
  const input = validate(
    z.strictObject({ password: z.string().min(1).max(256), code }),
    body
  )
  const {
    rows: [u],
  } = await pool.query(
    'SELECT password_hash, totp_secret, totp_enabled, totp_last_step FROM hr.users WHERE id = $1',
    [session.user_id]
  )
  if (!u.totp_enabled) return { enabled: false }
  if (!(await verifyPassword(input.password, u.password_hash)))
    throw new HttpError(403, 'Password is incorrect')
  if (verifyTotp(open(u.totp_secret), input.code, u.totp_last_step) === null)
    throw new HttpError(403, 'Invalid authentication code')
  await pool.query(
    'UPDATE hr.users SET totp_enabled = false, totp_secret = NULL, totp_last_step = NULL WHERE id = $1',
    [session.user_id]
  )
  return { enabled: false }
}

const prefs = z.strictObject({
  language: z.enum(['en', 'it', 'sq']).optional(),
  locale: z
    .string()
    .regex(/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/)
    .max(20)
    .optional(),
  time_zone: z
    .string()
    .max(64)
    .refine((tz) => {
      try {
        new Intl.DateTimeFormat('en', { timeZone: tz })
        return true
      } catch {
        return false
      }
    }, 'Unknown time zone')
    .optional(),
  dashboard: z
    .strictObject({
      order: z.array(z.string().max(40)).max(40),
      hidden: z.array(z.string().max(40)).max(40),
    })
    .optional(),
})
export async function getPreferences(pool, session) {
  const { rows } = await pool.query(
    'SELECT data FROM hr.user_preferences WHERE user_id = $1',
    [session.user_id]
  )
  return rows[0]?.data ?? {}
}
export async function setPreferences(pool, session, body) {
  const input = validate(prefs, body)
  const { rows } = await pool.query(
    `INSERT INTO hr.user_preferences (user_id, data) VALUES ($1, $2)
     ON CONFLICT (user_id) DO UPDATE SET data = hr.user_preferences.data || $2, updated_at = now() RETURNING data`,
    [session.user_id, input]
  )
  return rows[0].data
}

export async function companies(pool, session) {
  const { rows } = await pool.query(
    `SELECT t.slug AS tenant, c.slug AS company, c.name, m.role, c.id = $2 AS current
     FROM hr.memberships m JOIN hr.companies c ON c.id = m.company_id AND c.tenant_id = m.tenant_id
     JOIN hr.tenants t ON t.id = m.tenant_id WHERE m.user_id = $1 ORDER BY c.name`,
    [session.user_id, session.company_id]
  )
  return rows
}
export async function switchCompany(
  pool,
  session,
  request,
  response,
  secure,
  body
) {
  const input = validate(
    z.strictObject({ tenant: z.string().max(63), company: z.string().max(63) }),
    body
  )
  const {
    rows: [m],
  } = await pool.query(
    `SELECT m.tenant_id, m.company_id, m.user_id, m.role, u.email, u.must_change_password, u.totp_enabled, c.name AS company_name, c.country, c.currency, c.time_zone
     FROM hr.memberships m JOIN hr.users u ON u.id = m.user_id JOIN hr.companies c ON c.id = m.company_id
     JOIN hr.tenants t ON t.id = m.tenant_id WHERE m.user_id = $1 AND t.slug = $2 AND c.slug = $3`,
    [session.user_id, input.tenant, input.company]
  )
  if (!m) throw new HttpError(403, 'You do not have access to that company')
  return startSession(pool, m, request, response, secure, 'session.switched')
}

// ───────── admin
const adminOnly = (session) => {
  if (!ROLE_GROUPS.ADM.includes(session.role))
    throw new HttpError(403, 'You do not have permission for this action')
}
async function memberUser(db, session, userId) {
  const { rows } = await db.query(
    'SELECT 1 FROM hr.memberships WHERE user_id = $1 AND company_id = $2',
    [userId, session.company_id]
  )
  if (!rows.length) throw new HttpError(404, 'Member not found')
}
export async function adminResetPassword(db, session, userId, body) {
  adminOnly(session)
  const input = validate(z.strictObject({ password }), body)
  await memberUser(db, session, userId)
  if (userId === session.user_id)
    throw new HttpError(
      400,
      'Use Security settings to change your own password'
    )
  await db.query(
    'UPDATE hr.users SET password_hash = $1, must_change_password = true WHERE id = $2',
    [await hashPassword(input.password), userId]
  )
  await db.query('DELETE FROM hr.sessions WHERE user_id = $1', [userId])
  await audit(db, session, 'member.password_reset', userId)
  return { ok: true }
}
export async function adminSetDisabled(db, session, userId, body) {
  adminOnly(session)
  const { disabled } = validate(z.strictObject({ disabled: z.boolean() }), body)
  await memberUser(db, session, userId)
  if (userId === session.user_id)
    throw new HttpError(400, 'You cannot disable your own account')
  await db.query(
    'UPDATE hr.users SET disabled_at = CASE WHEN $1 THEN now() ELSE NULL END WHERE id = $2',
    [disabled, userId]
  )
  if (disabled)
    await db.query('DELETE FROM hr.sessions WHERE user_id = $1', [userId])
  await audit(
    db,
    session,
    disabled ? 'member.disabled' : 'member.enabled',
    userId
  )
  return { ok: true }
}
export async function adminResetMfa(db, session, userId) {
  adminOnly(session)
  await memberUser(db, session, userId)
  await db.query(
    'UPDATE hr.users SET totp_enabled = false, totp_secret = NULL, totp_last_step = NULL WHERE id = $1',
    [userId]
  )
  await audit(db, session, 'member.mfa_reset', userId)
  return { ok: true }
}

// ───────── self-service password recovery (token delivered through the email outbox)
export async function forgotPassword(pool, origin, body) {
  const input = validate(
    z.strictObject({
      tenant: z.string().max(63),
      company: z.string().max(63),
      email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
    }),
    body
  )
  const {
    rows: [m],
  } = await pool.query(
    `SELECT m.tenant_id, m.company_id, m.user_id FROM hr.memberships m JOIN hr.users u ON u.id = m.user_id
     JOIN hr.companies c ON c.id = m.company_id JOIN hr.tenants t ON t.id = m.tenant_id
     WHERE t.slug = $1 AND c.slug = $2 AND u.email = $3 AND u.disabled_at IS NULL`,
    [input.tenant, input.company, input.email]
  )
  if (m) {
    const token = randomBytes(32).toString('hex')
    await transaction(pool, m, async (db) => {
      await db.query(
        'DELETE FROM hr.password_resets WHERE user_id = $1 OR expires_at < now()',
        [m.user_id]
      )
      await db.query(
        "INSERT INTO hr.password_resets (token_hash, user_id, expires_at) VALUES ($1,$2, now() + interval '1 hour')",
        [createHash('sha256').update(token).digest('hex'), m.user_id]
      )
      await db.query(
        `INSERT INTO hr.email_outbox (tenant_id, company_id, user_id, subject, body) VALUES ($1,$2,$3,$4,$5)`,
        [
          m.tenant_id,
          m.company_id,
          m.user_id,
          'Reset your TiTech HRMS password',
          `Use this link within one hour to choose a new password:\n${origin}/reset-password?token=${token}\n\nIf you did not ask for this, ignore this message.`,
        ]
      )
    })
  }
  // Same answer whether or not the account exists.
  return { ok: true }
}
export async function resetPassword(pool, body) {
  const input = validate(
    z.strictObject({ token: z.string().regex(/^[a-f0-9]{64}$/), password }),
    body
  )
  const hash = createHash('sha256').update(input.token).digest('hex')
  const {
    rows: [r],
  } = await pool.query(
    'DELETE FROM hr.password_resets WHERE token_hash = $1 AND expires_at > now() RETURNING user_id',
    [hash]
  )
  if (!r) throw new HttpError(400, 'This reset link is invalid or has expired')
  await pool.query(
    'UPDATE hr.users SET password_hash = $1, must_change_password = false WHERE id = $2',
    [await hashPassword(input.password), r.user_id]
  )
  await pool.query('DELETE FROM hr.sessions WHERE user_id = $1', [r.user_id])
  return { ok: true }
}
void hashToken
