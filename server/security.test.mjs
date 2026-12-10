import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { test } from 'node:test'
import { database, transaction } from './db.mjs'
import { createApi } from './index.mjs'
import { hashPassword } from './password.mjs'
import { hotp } from './totp.mjs'

test('MFA, password lifecycle, company switching, preferences and contract changes', async (t) => {
  const ownerUrl = process.env.TEST_DATABASE_ADMIN_URL
  const appUrl = process.env.TEST_DATABASE_URL
  assert.ok(ownerUrl && appUrl)
  process.env.HR_MFA_KEY = randomBytes(32).toString('hex')
  const owner = database(ownerUrl)
  const app = database(appUrl)
  t.after(() => Promise.all([owner.end(), app.end()]))
  const origin = 'http://localhost:3000'
  const server = createApi(app, { origin })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => new Promise((r) => server.close(r)))
  const base = `http://127.0.0.1:${server.address().port}/api`
  const key = randomBytes(6).toString('hex')
  const pw = randomBytes(24).toString('base64url')
  const hash = await hashPassword(pw)
  await owner.query('DELETE FROM hr.sign_in_limits')
  const f = await transaction(owner, null, async (db) => {
    const {
      rows: [tenant],
    } = await db.query(
      "INSERT INTO hr.tenants (name, slug) VALUES ('S', $1) RETURNING id, slug",
      [`s-${key}`]
    )
    const {
      rows: [a, b],
    } = await db.query(
      `INSERT INTO hr.companies (tenant_id, slug, name, country, currency, time_zone)
       VALUES ($1,'a','A','IT','EUR','Europe/Rome'), ($1,'b','B','AL','ALL','Europe/Tirane') RETURNING id, tenant_id, slug`,
      [tenant.id]
    )
    const mk = async (label, role, company) => {
      const email = `${label}-${key}@example.test`
      const {
        rows: [u],
      } = await db.query(
        'INSERT INTO hr.users (email, password_hash) VALUES ($1,$2) RETURNING id',
        [email, hash]
      )
      await db.query('INSERT INTO hr.memberships VALUES ($1,$2,$3,$4)', [
        company.tenant_id,
        company.id,
        u.id,
        role,
      ])
      return { id: u.id, email, tenant, company }
    }
    const admin = await mk('admin', 'company_administrator', a)
    await db.query('INSERT INTO hr.memberships VALUES ($1,$2,$3,$4)', [
      b.tenant_id,
      b.id,
      admin.id,
      'hr_manager',
    ])
    const hr = await mk('hr', 'hr_manager', a)
    const worker = await mk('worker', 'hr_employee', a)
    return { admin, hr, worker, a, b, tenant }
  })
  const call = async (path, { method = 'GET', body, cookie } = {}) => {
    const r = await fetch(base + path, {
      method,
      headers: {
        origin,
        ...(cookie ? { cookie } : {}),
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    })
    return {
      status: r.status,
      data: await r.json().catch(() => null),
      cookie: r.headers.get('set-cookie')?.split(';')[0],
    }
  }
  const signIn = (u, extra = {}, password = pw, company = u.company) =>
    call('/session', {
      method: 'POST',
      body: {
        tenant: u.tenant.slug,
        company: company.slug,
        email: u.email,
        password,
        ...extra,
      },
    })

  // MFA enrolment and challenge
  const s1 = await signIn(f.admin)
  assert.equal(s1.status, 200)
  assert.equal(s1.data.mfa_enabled, false)
  const setup = await call('/me/mfa/setup', {
    method: 'POST',
    cookie: s1.cookie,
    body: {},
  })
  assert.equal(setup.status, 200)
  assert.match(setup.data.uri, /^otpauth:\/\/totp\//)
  assert.equal(
    (
      await call('/me/mfa/enable', {
        method: 'POST',
        cookie: s1.cookie,
        body: { code: '000000' },
      })
    ).status,
    400
  )
  const step = Math.floor(Date.now() / 30000)
  assert.equal(
    (
      await call('/me/mfa/enable', {
        method: 'POST',
        cookie: s1.cookie,
        body: { code: hotp(setup.data.secret, step) },
      })
    ).status,
    200
  )
  const noCode = await signIn(f.admin)
  assert.equal(noCode.status, 401)
  assert.equal(noCode.data.mfa_required, true)
  assert.equal((await signIn(f.admin, { code: '123456' })).status, 401)
  assert.equal(
    (await signIn(f.admin, { code: hotp(setup.data.secret, step) })).status,
    401,
    'a used code cannot be replayed'
  )
  const ok = await signIn(f.admin, { code: hotp(setup.data.secret, step + 1) })
  assert.equal(ok.status, 200)
  assert.equal(ok.data.mfa_enabled, true)
  let admin = ok.cookie

  // company switching keeps the user's own memberships only
  const list = await call('/session/companies', { cookie: admin })
  assert.equal(list.data.length, 2)
  const sw = await call('/session/switch', {
    method: 'POST',
    cookie: admin,
    body: { tenant: f.tenant.slug, company: 'b' },
  })
  assert.equal(sw.status, 200)
  assert.equal(sw.data.company_name, 'B')
  assert.equal(
    (await call('/session', { cookie: sw.cookie })).data.role,
    'hr_manager'
  )
  assert.equal(
    (
      await call('/session/switch', {
        method: 'POST',
        cookie: sw.cookie,
        body: { tenant: 'nope', company: 'a' },
      })
    ).status,
    403
  )
  assert.equal(
    (await call('/session', { cookie: admin })).status,
    401,
    'switching replaces the old session'
  )
  const back = await call('/session/switch', {
    method: 'POST',
    cookie: sw.cookie,
    body: { tenant: f.tenant.slug, company: 'a' },
  })
  assert.equal(back.data.company_name, 'A')
  admin = back.cookie
  const worker = (await signIn(f.worker)).cookie
  assert.equal(
    (
      await call('/session/switch', {
        method: 'POST',
        cookie: worker,
        body: { tenant: f.tenant.slug, company: 'b' },
      })
    ).status,
    403
  )

  // preferences
  assert.equal(
    (
      await call('/preferences', {
        method: 'PUT',
        cookie: worker,
        body: { language: 'it', time_zone: 'Europe/Rome' },
      })
    ).status,
    200
  )
  assert.equal(
    (
      await call('/preferences', {
        method: 'PUT',
        cookie: worker,
        body: { time_zone: 'Mars/Base' },
      })
    ).status,
    400
  )
  assert.equal(
    (await call('/preferences', { cookie: worker })).data.language,
    'it'
  )
  assert.equal(
    (await call('/preferences', { cookie: admin })).data.language,
    undefined
  )

  // admin reset forces a password change and blocks everything else until done
  assert.equal(
    (
      await call(`/admin/members/${f.worker.id}/reset-password`, {
        method: 'POST',
        cookie: (await signIn(f.hr)).cookie,
        body: { password: 'long-enough-password-1' },
      })
    ).status,
    403
  )
  assert.equal(
    (
      await call(`/admin/members/${f.worker.id}/reset-password`, {
        method: 'POST',
        cookie: admin,
        body: { password: 'temporary-password-123' },
      })
    ).status,
    200
  )
  assert.equal(
    (await call('/employees', { cookie: worker })).status,
    401,
    'old sessions are revoked'
  )
  const tmp = await signIn(f.worker, {}, 'temporary-password-123')
  assert.equal(tmp.data.must_change_password, true)
  const blocked = await call('/employees', { cookie: tmp.cookie })
  assert.equal(blocked.status, 403)
  assert.equal(blocked.data.must_change_password, true)
  assert.equal(
    (
      await call('/me/password', {
        method: 'POST',
        cookie: tmp.cookie,
        body: {
          current_password: 'temporary-password-123',
          new_password: 'a-brand-new-password-9',
        },
      })
    ).status,
    200
  )
  assert.equal((await call('/employees', { cookie: tmp.cookie })).status, 200)
  assert.equal(
    (await signIn(f.worker, {}, 'a-brand-new-password-9')).status,
    200
  )

  // forgot / reset through the outbox
  assert.equal(
    (
      await call('/password/forgot', {
        method: 'POST',
        body: {
          tenant: f.tenant.slug,
          company: 'a',
          email: 'nobody@example.test',
        },
      })
    ).status,
    200
  )
  assert.equal(
    (
      await call('/password/forgot', {
        method: 'POST',
        body: { tenant: f.tenant.slug, company: 'a', email: f.hr.email },
      })
    ).status,
    200
  )
  const {
    rows: [mail],
  } = await owner.query(
    "SELECT body FROM hr.email_outbox WHERE user_id = $1 AND subject LIKE 'Reset%'",
    [f.hr.id]
  )
  const token = mail.body.match(/token=([a-f0-9]{64})/)[1]
  assert.equal(
    (
      await call('/password/reset', {
        method: 'POST',
        body: { token, password: 'short' },
      })
    ).status,
    400
  )
  assert.equal(
    (
      await call('/password/reset', {
        method: 'POST',
        body: { token, password: 'reset-by-email-password-1' },
      })
    ).status,
    200
  )
  assert.equal(
    (
      await call('/password/reset', {
        method: 'POST',
        body: { token, password: 'reset-by-email-password-2' },
      })
    ).status,
    400,
    'tokens are single-use'
  )
  assert.equal(
    (await signIn(f.hr, {}, 'reset-by-email-password-1')).status,
    200
  )

  // MFA can be reset by an administrator, disabled with password + code, and users can be disabled
  assert.equal(
    (
      await call(`/admin/members/${f.hr.id}/status`, {
        method: 'POST',
        cookie: admin,
        body: { disabled: true },
      })
    ).status,
    200
  )
  assert.equal(
    (await signIn(f.hr, {}, 'reset-by-email-password-1')).status,
    401
  )
  assert.equal(
    (
      await call(`/admin/members/${f.admin.id}/mfa-reset`, {
        method: 'POST',
        cookie: admin,
        body: {},
      })
    ).status,
    200
  )
  assert.equal((await signIn(f.admin)).status, 200)

  // contracts: amend and terminate early
  const emp = await call('/employees', {
    method: 'POST',
    cookie: admin,
    body: {
      first_name: 'C',
      last_name: 'T',
      work_email: `c-${key}@example.test`,
      job_title: 'X',
      hire_date: '2026-01-01',
      department_id: null,
      status: 'active',
    },
  })
  const ct = await call(`/employees/${emp.data.id}/contracts`, {
    method: 'POST',
    cookie: admin,
    body: {
      reference: `K-${key}`,
      kind: 'fixed_term',
      starts_on: '2026-01-01',
      ends_on: '2026-12-31',
    },
  })
  assert.equal(ct.status, 201)
  const path = `/employees/${emp.data.id}/contracts/${ct.data.id}`
  assert.equal(
    (
      await call(path, {
        method: 'PATCH',
        cookie: admin,
        body: { action: 'amend', ends_on: null },
      })
    ).status,
    400
  )
  assert.equal(
    (
      await call(path, {
        method: 'PATCH',
        cookie: admin,
        body: { action: 'amend', ends_on: '2027-03-31' },
      })
    ).status,
    200
  )
  assert.equal(
    (
      await call(path, {
        method: 'PATCH',
        cookie: admin,
        body: {
          action: 'terminate',
          terminated_on: '2026-09-30',
          reason: 'Mutual agreement',
        },
      })
    ).status,
    200
  )
  const rows = (
    await call(`/employees/${emp.data.id}/contracts`, { cookie: admin })
  ).data
  assert.equal(rows[0].terminated_on, '2026-09-30')
  assert.equal(rows[0].ends_on, '2026-09-30')
  assert.equal(
    (
      await call(path, {
        method: 'PATCH',
        cookie: admin,
        body: { action: 'amend', reference: 'again' },
      })
    ).status,
    409
  )
  const renewal = await call(`/employees/${emp.data.id}/contracts`, {
    method: 'POST',
    cookie: admin,
    body: {
      reference: `K2-${key}`,
      kind: 'permanent',
      starts_on: '2026-10-01',
      ends_on: null,
    },
  })
  assert.equal(
    renewal.status,
    201,
    'a renewal can start right after termination'
  )
})
