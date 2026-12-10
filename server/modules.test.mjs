import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { test } from 'node:test'
import { database, transaction } from './db.mjs'
import { createApi } from './index.mjs'
import { hashPassword } from './password.mjs'

test('HR modules enforce scope, approvals, payroll rules and tenant isolation', async (t) => {
  const ownerUrl = process.env.TEST_DATABASE_ADMIN_URL
  const appUrl = process.env.TEST_DATABASE_URL
  assert.ok(
    ownerUrl && appUrl,
    'Provide migrated test database connection URLs'
  )
  const owner = database(ownerUrl)
  const app = database(appUrl)
  t.after(() => Promise.all([owner.end(), app.end()]))
  process.env.HR_STORAGE_DIR = `/tmp/hr-test-${randomBytes(4).toString('hex')}`
  const origin = 'http://localhost:3000'
  const server = createApi(app, { origin })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => new Promise((resolve) => server.close(resolve)))
  const base = `http://127.0.0.1:${server.address().port}/api`
  const key = randomBytes(6).toString('hex')
  const password = randomBytes(24).toString('base64url')
  const hash = await hashPassword(password)
  await owner.query('DELETE FROM hr.sign_in_limits')

  const f = await transaction(owner, null, async (db) => {
    const {
      rows: [tenant],
    } = await db.query(
      "INSERT INTO hr.tenants (name, slug) VALUES ('T', $1) RETURNING id, slug",
      [`m-${key}`]
    )
    const {
      rows: [co, co2],
    } = await db.query(
      `INSERT INTO hr.companies (tenant_id, slug, name, country, currency, time_zone)
       VALUES ($1,'one','One','IT','EUR','Europe/Rome'), ($1,'two','Two','IT','EUR','Europe/Rome') RETURNING id, tenant_id, slug`,
      [tenant.id]
    )
    const make = async (label, role, company, employeeOf) => {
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
      let employee = null
      if (employeeOf) {
        const { rows } = await db.query(
          `INSERT INTO hr.employees (tenant_id, company_id, user_id, first_name, last_name, work_email, job_title, hire_date, manager_id)
           VALUES ($1,$2,$3,$4,'Test',$5,'Role','2024-01-02',$6) RETURNING id`,
          [
            company.tenant_id,
            company.id,
            u.id,
            label,
            email,
            employeeOf === true ? null : employeeOf,
          ]
        )
        employee = rows[0].id
      }
      return { email, tenant, company, employee }
    }
    const manager = await make('manager', 'department_manager', co, true)
    const employee = await make('employee', 'employee', co, manager.employee)
    const stranger = await make('stranger', 'employee', co, true)
    return {
      admin: await make('admin', 'company_administrator', co, false),
      hr: await make('hr', 'hr_employee', co, false),
      payroll: await make('payroll', 'payroll_manager', co, false),
      manager,
      employee,
      stranger,
      other: await make('other', 'company_administrator', co2, false),
    }
  })

  async function call(path, { method = 'GET', body, cookie, raw } = {}) {
    const headers = { origin }
    if (cookie) headers.cookie = cookie
    if (body !== undefined && !raw) headers['content-type'] = 'application/json'
    if (raw) Object.assign(headers, raw.headers)
    const response = await fetch(`${base}${path}`, {
      method,
      headers,
      body: raw
        ? raw.body
        : body === undefined
          ? undefined
          : JSON.stringify(body),
    })
    const text = await response.text()
    let data
    try {
      data = JSON.parse(text)
    } catch {
      data = text
    }
    return { status: response.status, data }
  }
  const login = async (u) => {
    const r = await fetch(`${base}/session`, {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json' },
      body: JSON.stringify({
        tenant: u.tenant.slug,
        company: u.company.slug,
        email: u.email,
        password,
      }),
    })
    assert.equal(r.status, 200)
    return r.headers.get('set-cookie').split(';')[0]
  }
  const c = {}
  for (const k of Object.keys(f)) c[k] = await login(f[k])
  const post = (cookie, kind, body) =>
    call(`/records/${kind}`, { method: 'POST', cookie, body })

  // reference data: HR creates, employees may read, employees may not write
  const lt = await post(c.admin, 'leave_type', {
    name: 'Annual',
    category: 'annual',
    paid: true,
    annual_days: 20,
    accrual: 'annual',
  })
  assert.equal(lt.status, 201)
  assert.equal(
    (await post(c.employee, 'leave_type', { name: 'X', category: 'annual' }))
      .status,
    403
  )
  assert.equal(
    (await call('/records/leave_type', { cookie: c.employee })).data.total,
    1
  )
  assert.equal(
    (await call('/records/leave_type/' + 'not-a-uuid', { cookie: c.employee }))
      .status,
    400
  )

  // leave: allocation via accrual, self-service request, team-manager approval, scope
  assert.equal(
    (
      await call('/actions/accrue-leave', {
        method: 'POST',
        cookie: c.hr,
        body: { year: 2026 },
      })
    ).status,
    403
  )
  assert.equal(
    (
      await call('/actions/accrue-leave', {
        method: 'POST',
        cookie: c.admin,
        body: { year: 2026 },
      })
    ).status,
    200
  )
  const bal = await call('/leave/balances/summary?year=2026', {
    cookie: c.employee,
  })
  assert.equal(bal.data[0].allocated, 20)
  const req = await post(c.employee, 'leave_request', {
    leave_type: lt.data.id,
    from_date: '2026-03-02',
    to_date: '2026-03-06',
    employee: f.stranger.employee,
  })
  assert.equal(req.status, 201)
  const own = await call(`/records/leave_request/${req.data.id}`, {
    cookie: c.employee,
  })
  assert.equal(
    own.data.data.employee,
    f.employee.employee,
    'owner is forced to the caller'
  )
  assert.equal(own.data.data.days, 5)
  assert.equal(
    (
      await call(`/records/leave_request/${req.data.id}`, {
        cookie: c.stranger,
      })
    ).status,
    404
  )
  assert.equal(
    (
      await call(`/records/leave_request/${req.data.id}/transition`, {
        method: 'POST',
        cookie: c.employee,
        body: { to: 'approved' },
      })
    ).status,
    403
  )
  assert.equal(
    (
      await call(`/records/leave_request/${req.data.id}/transition`, {
        method: 'POST',
        cookie: c.employee,
        body: { to: 'submitted' },
      })
    ).status,
    200
  )
  assert.equal(
    (
      await call(`/records/leave_request/${req.data.id}/transition`, {
        method: 'POST',
        cookie: c.stranger,
        body: { to: 'approved' },
      })
    ).status,
    404
  )
  assert.equal(
    (
      await call(`/records/leave_request/${req.data.id}/transition`, {
        method: 'POST',
        cookie: c.manager,
        body: { to: 'approved' },
      })
    ).status,
    200
  )
  assert.equal(
    (await call('/leave/balances/summary?year=2026', { cookie: c.employee }))
      .data[0].available,
    15
  )
  assert.equal(
    (
      await call(
        `/leave/balances/summary?year=2026&employee=${f.employee.employee}`,
        {
          cookie: c.stranger,
        }
      )
    ).status,
    403
  )
  assert.ok(
    (await call('/notifications', { cookie: c.employee })).data.items.length >=
      1
  )
  const tooMuch = await post(c.employee, 'leave_request', {
    leave_type: lt.data.id,
    from_date: '2026-04-01',
    to_date: '2026-04-30',
  })
  assert.equal(
    (
      await call(`/records/leave_request/${tooMuch.data.id}/transition`, {
        method: 'POST',
        cookie: c.employee,
        body: { to: 'submitted' },
      })
    ).status,
    409
  )

  // sensitive data: HR employee cannot see bank or salary; employee sees own only
  const bank = await post(c.payroll, 'bank_account', {
    employee: f.employee.employee,
    bank_name: 'Banca',
    account_holder: 'E T',
    iban: 'IT60X0542811101000000123456',
  })
  assert.equal(bank.status, 201)
  assert.equal(
    (await call('/records/bank_account', { cookie: c.hr })).data.total,
    0
  )
  assert.equal(
    (await call('/records/bank_account', { cookie: c.employee })).data.total,
    1
  )
  assert.equal(
    (await call('/records/bank_account', { cookie: c.stranger })).data.total,
    0
  )
  assert.equal(
    (await call('/records/bank_account', { cookie: c.manager })).data.total,
    0
  )
  assert.equal(
    (await call('/records/salary_record', { cookie: c.hr })).data.total,
    0
  )

  // payroll: no invented statutory numbers; approval needs explicit acknowledgement
  const comp = await post(c.payroll, 'salary_component', {
    name: 'Meal allowance',
    type: 'allowance',
    calculation: 'fixed',
    amount: 100,
  })
  const ded = await post(c.payroll, 'salary_component', {
    name: 'Union fee',
    type: 'deduction',
    calculation: 'percent_of_base',
    amount: 1,
  })
  assert.equal(comp.status, 201)
  const st = await post(c.payroll, 'salary_structure', {
    name: 'Std IT',
    country: 'IT',
    currency: 'EUR',
    components: 'Meal allowance, Union fee',
  })
  await post(c.payroll, 'compensation', {
    employee: f.employee.employee,
    structure: st.data.id,
    base_salary: 3000,
    effective_from: '2026-01-01',
  })
  void ded
  const period = await post(c.payroll, 'payroll_period', {
    name: 'March 2026',
    starts_on: '2026-03-01',
    ends_on: '2026-03-31',
    country: 'IT',
  })
  const run = await call('/actions/payroll-run', {
    method: 'POST',
    cookie: c.payroll,
    body: { period_id: period.data.id },
  })
  assert.equal(run.status, 200)
  assert.equal(run.data.entries, 1)
  assert.equal(run.data.statutory, 'no_verified_package')
  assert.equal(run.data.totals.gross, 3100)
  assert.equal(run.data.totals.net, 3070)
  assert.equal(
    (
      await call('/actions/payroll-run', {
        method: 'POST',
        cookie: c.hr,
        body: { period_id: period.data.id },
      })
    ).status,
    403
  )
  const tr = (cookie, to, extra = {}) =>
    call(`/records/payroll_period/${period.data.id}/transition`, {
      method: 'POST',
      cookie,
      body: { to, ...extra },
    })
  assert.equal((await tr(c.payroll, 'in_review')).status, 200)
  assert.equal(
    (await tr(c.payroll, 'approved')).status,
    403,
    'payroll manager cannot approve'
  )
  assert.equal(
    (await tr(c.admin, 'approved', { note: 'ok' })).status,
    409,
    'needs acknowledgement'
  )
  assert.equal(
    (
      await tr(c.admin, 'approved', {
        acknowledge: true,
        note: 'Company-policy run',
      })
    ).status,
    200
  )
  const slips = await call('/records/payslip', { cookie: c.employee })
  assert.equal(slips.data.total, 1)
  assert.equal(slips.data.items[0].data.net, 3070)
  assert.equal(
    (await call('/records/payslip', { cookie: c.stranger })).data.total,
    0
  )
  assert.equal(
    (await call('/records/payroll_entry', { cookie: c.employee })).data.total,
    0
  )

  // tenant isolation, files and audit
  assert.equal(
    (await call('/records/leave_type', { cookie: c.other })).data.total,
    0
  )
  assert.equal(
    (await call(`/records/leave_request/${req.data.id}`, { cookie: c.other }))
      .status,
    404
  )
  const file = await call('/files', {
    method: 'POST',
    cookie: c.employee,
    body: '%PDF-1.4 test',
    raw: {
      headers: { 'content-type': 'application/pdf', 'x-file-name': 'id.pdf' },
      body: '%PDF-1.4 test',
    },
  })
  assert.equal(file.status, 201)
  const doc = await post(c.employee, 'document', {
    title: 'My ID',
    category: 'identification',
    file: file.data.id,
    visibility: 'hr_only',
  })
  assert.equal(doc.status, 201)
  assert.equal(
    (await call(`/files/${file.data.id}`, { cookie: c.stranger })).status,
    404
  )
  assert.equal(
    (await call(`/files/${file.data.id}`, { cookie: c.hr })).status,
    200
  )
  assert.equal(
    (await call(`/files/${file.data.id}`, { cookie: c.other })).status,
    404
  )
  assert.equal(
    (
      await call('/files', {
        method: 'POST',
        cookie: c.employee,
        raw: {
          headers: { 'content-type': 'application/pdf' },
          body: 'not a pdf',
        },
      })
    ).status,
    415
  )
  assert.equal((await call('/audit', { cookie: c.hr })).status, 403)
  assert.ok((await call('/audit', { cookie: c.admin })).data.length > 5)
  assert.equal((await call('/admin/members', { cookie: c.hr })).status, 403)
  assert.equal((await call('/reports/salary', { cookie: c.hr })).status, 403)
  assert.equal((await call('/reports/headcount', { cookie: c.hr })).status, 200)
  assert.equal((await call('/insights', { cookie: c.employee })).status, 200)
  assert.equal((await call('/insights', { cookie: c.admin })).status, 200)

  // lifecycle: onboarding checklist and clock in/out
  assert.equal(
    (
      await call('/actions/start-process', {
        method: 'POST',
        cookie: c.hr,
        body: { employee_id: f.employee.employee, process: 'onboarding' },
      })
    ).status,
    200
  )
  assert.equal(
    (await call('/records/checklist_task', { cookie: c.employee })).data.total,
    7
  )
  assert.equal(
    (
      await call('/actions/clock', {
        method: 'POST',
        cookie: c.employee,
        body: { action: 'in' },
      })
    ).status,
    200
  )
  assert.equal(
    (
      await call('/actions/clock', {
        method: 'POST',
        cookie: c.employee,
        body: { action: 'in' },
      })
    ).status,
    409
  )
  assert.equal(
    (
      await call('/actions/clock', {
        method: 'POST',
        cookie: c.employee,
        body: { action: 'out' },
      })
    ).status,
    200
  )
  assert.equal(
    (
      await call('/actions/reminders', {
        method: 'POST',
        cookie: c.admin,
        body: {},
      })
    ).status,
    200
  )
})
