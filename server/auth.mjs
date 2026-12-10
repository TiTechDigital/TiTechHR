import { z } from 'zod'
import { createHash, randomBytes } from 'node:crypto'
import { transaction } from './db.mjs'
import { HttpError, readJson, validate } from './http.mjs'
import { verifyPassword } from './password.mjs'
import { open, verifyTotp } from './totp.mjs'

const cookieName = 'titech_session'
const maxAge = 8 * 60 * 60
const digest = (value) => createHash('sha256').update(value).digest('hex')
const slug = z.string().regex(/^[a-z0-9][a-z0-9-]{0,62}$/)
const credentials = z.strictObject({
  tenant: slug,
  company: slug,
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  password: z.string().min(1).max(256),
  code: z
    .string()
    .regex(/^\d{6}$/)
    .optional(),
})

const membershipProjection = `
  m.tenant_id, m.company_id, m.user_id, m.role, u.email, u.must_change_password, u.totp_enabled,
  c.name AS company_name, c.country, c.currency, c.time_zone
`

function cookie(token, age, secure) {
  return `${cookieName}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${secure ? '; Secure' : ''}`
}

function tokenHash(request) {
  const token = request.headers.cookie
    ?.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${cookieName}=`))
    ?.slice(cookieName.length + 1)
  if (token && /^[a-f0-9]{64}$/.test(token)) return digest(token)
}

export function sessionInfo(session) {
  const {
    email,
    role,
    company_name,
    country,
    currency,
    time_zone,
    must_change_password,
    totp_enabled,
  } = session
  return {
    email,
    role,
    company_name,
    country,
    currency,
    time_zone,
    must_change_password,
    mfa_enabled: totp_enabled,
  }
}

export async function currentSession(pool, request) {
  const hash = tokenHash(request)
  if (!hash) throw new HttpError(401, 'Sign in to continue')
  const {
    rows: [session],
  } = await pool.query(
    `SELECT ${membershipProjection}
     FROM hr.sessions s
     JOIN hr.memberships m USING (tenant_id, company_id, user_id)
     JOIN hr.users u ON u.id = m.user_id
     JOIN hr.companies c ON c.id = m.company_id
     WHERE s.token_hash = $1 AND s.expires_at > now() AND u.disabled_at IS NULL`,
    [hash]
  )
  if (!session) throw new HttpError(401, 'Sign in to continue')
  return session
}

export async function signIn(pool, request, response, secure) {
  const address = digest(request.socket.remoteAddress ?? 'unknown')
  const input = validate(credentials, await readJson(request))
  const account = digest(`${input.tenant}/${input.company}/${input.email}`)
  await transaction(pool, null, async (db) => {
    await db.query(
      "DELETE FROM hr.sign_in_limits WHERE window_starts_at < now() - interval '1 day'"
    )
    for (const [key, maximum] of [
      [`ip:${address}`, 30],
      [`account:${account}`, 8],
    ]) {
      const {
        rows: [{ attempts }],
      } = await db.query(
        `INSERT INTO hr.sign_in_limits (key, window_starts_at, attempts)
         VALUES ($1, now(), 1)
         ON CONFLICT (key) DO UPDATE SET
           attempts = CASE WHEN hr.sign_in_limits.window_starts_at < now() - interval '15 minutes'
                           THEN 1 ELSE least(hr.sign_in_limits.attempts + 1, 1000) END,
           window_starts_at = CASE WHEN hr.sign_in_limits.window_starts_at < now() - interval '15 minutes'
                                   THEN now() ELSE hr.sign_in_limits.window_starts_at END
         RETURNING attempts`,
        [key]
      )
      if (attempts > maximum)
        throw new HttpError(
          429,
          'Too many sign-in attempts. Try again in 15 minutes.'
        )
    }
  })
  const {
    rows: [membership],
  } = await pool.query(
    `SELECT ${membershipProjection}, u.password_hash, u.totp_secret, u.totp_last_step
     FROM hr.memberships m
     JOIN hr.users u ON u.id = m.user_id
     JOIN hr.companies c ON c.id = m.company_id
     JOIN hr.tenants t ON t.id = m.tenant_id
     WHERE t.slug = $1 AND c.slug = $2 AND u.email = $3 AND u.disabled_at IS NULL`,
    [input.tenant, input.company, input.email]
  )
  const matches = await verifyPassword(
    input.password,
    membership?.password_hash
  )
  if (!membership || !matches)
    throw new HttpError(401, 'Invalid sign-in credentials')
  let step = null
  if (membership.totp_enabled) {
    if (!input.code)
      throw new HttpError(
        401,
        'Enter the 6-digit code from your authenticator app',
        { mfa_required: true }
      )
    step = verifyTotp(
      open(membership.totp_secret),
      input.code,
      membership.totp_last_step
    )
    if (step === null)
      throw new HttpError(401, 'Invalid or already used authentication code', {
        mfa_required: true,
      })
  }

  const token = randomBytes(32).toString('hex')
  if (step !== null)
    await pool.query('UPDATE hr.users SET totp_last_step = $1 WHERE id = $2', [
      step,
      membership.user_id,
    ])
  await transaction(pool, membership, async (db) => {
    await db.query(
      'DELETE FROM hr.sessions WHERE expires_at <= now() OR token_hash = $1',
      [tokenHash(request) ?? null]
    )
    await db.query(
      `INSERT INTO hr.sessions (token_hash, tenant_id, company_id, user_id, expires_at)
       VALUES ($1, $2, $3, $4, now() + $5::integer * interval '1 second')`,
      [
        digest(token),
        membership.tenant_id,
        membership.company_id,
        membership.user_id,
        maxAge,
      ]
    )
    await db.query(
      `INSERT INTO hr.audit_events (tenant_id, company_id, actor_id, action, resource_id)
       VALUES ($1, $2, $3, 'session.started', $3)`,
      [membership.tenant_id, membership.company_id, membership.user_id]
    )
    await db.query('DELETE FROM hr.sign_in_limits WHERE key = $1', [
      `account:${account}`,
    ])
  })
  response.setHeader('Set-Cookie', cookie(token, maxAge, secure))
  return sessionInfo(membership)
}

export async function startSession(
  pool,
  membership,
  request,
  response,
  secure,
  action
) {
  const token = randomBytes(32).toString('hex')
  await transaction(pool, membership, async (db) => {
    await db.query(
      'DELETE FROM hr.sessions WHERE expires_at <= now() OR token_hash = $1',
      [tokenHash(request) ?? null]
    )
    await db.query(
      `INSERT INTO hr.sessions (token_hash, tenant_id, company_id, user_id, expires_at)
       VALUES ($1,$2,$3,$4, now() + $5::integer * interval '1 second')`,
      [
        digest(token),
        membership.tenant_id,
        membership.company_id,
        membership.user_id,
        maxAge,
      ]
    )
    await db.query(
      `INSERT INTO hr.audit_events (tenant_id, company_id, actor_id, action, resource_id) VALUES ($1,$2,$3,$4,$3)`,
      [membership.tenant_id, membership.company_id, membership.user_id, action]
    )
  })
  response.setHeader('Set-Cookie', cookie(token, maxAge, secure))
  return sessionInfo(membership)
}

export const currentTokenHash = tokenHash
export const hashToken = digest

export async function signOut(pool, request, response, secure) {
  const hash = tokenHash(request)
  if (hash)
    await pool.query('DELETE FROM hr.sessions WHERE token_hash = $1', [hash])
  response.setHeader('Set-Cookie', cookie('', 0, secure))
}
