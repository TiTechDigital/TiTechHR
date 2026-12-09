import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { test } from 'node:test'
import { promisify } from 'node:util'
import { database, transaction } from './db.mjs'
import { createApi } from './index.mjs'
import { hashPassword } from './password.mjs'

test('authenticated workforce operations enforce role and company boundaries', async (t) => {
  const ownerUrl = process.env.TEST_DATABASE_ADMIN_URL
  const appUrl = process.env.TEST_DATABASE_URL
  assert.ok(
    ownerUrl && appUrl,
    'Provide migrated test database connection URLs'
  )
  for (const url of [ownerUrl, appUrl]) {
    assert.equal(
      new URL(url).pathname,
      '/titechhr_test',
      'Use a dedicated test database'
    )
  }
  const owner = database(ownerUrl)
  const app = database(appUrl)
  t.after(() => Promise.all([owner.end(), app.end()]))
  const origin = 'http://localhost:3000'
  const server = createApi(app, { origin })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => new Promise((resolve) => server.close(resolve)))
  const base = `http://127.0.0.1:${server.address().port}/api`
  const key = randomBytes(6).toString('hex')
  const password = randomBytes(24).toString('base64url')
  const hash = await hashPassword(password)
  const fixtures = await transaction(owner, null, async (db) => {
    const {
      rows: [tenant, otherTenant],
    } = await db.query(
      "INSERT INTO hr.tenants (name, slug) VALUES ('Test tenant', $1), ('Other tenant', $2) RETURNING id, slug",
      [`test-${key}`, `other-${key}`]
    )
    const {
      rows: [alpha, beta, gamma],
    } = await db.query(
      `INSERT INTO hr.companies (tenant_id, slug, name, country, currency, time_zone)
       VALUES ($1,'alpha','Alpha','IT','EUR','Europe/Rome'), ($1,'beta','Beta','IT','EUR','Europe/Rome'),
              ($2,'gamma','Gamma','AL','ALL','Europe/Tirane') RETURNING id, tenant_id, slug`,
      [tenant.id, otherTenant.id]
    )
    const users = []
    for (const [label, role, company] of [
      ['admin', 'company_administrator', alpha],
      ['other', 'company_administrator', beta],
      ['foreign', 'hr_manager', gamma],
      ['employee', 'employee', alpha],
      ['manager', 'department_manager', alpha],
      ['finance', 'finance_manager', alpha],
    ]) {
      const email = `${label}-${key}@example.test`
      const {
        rows: [user],
      } = await db.query(
        'INSERT INTO hr.users (email, password_hash) VALUES ($1,$2) RETURNING id',
        [email, hash]
      )
      await db.query('INSERT INTO hr.memberships VALUES ($1,$2,$3,$4)', [
        company.tenant_id,
        company.id,
        user.id,
        role,
      ])
      users.push({
        label,
        email,
        id: user.id,
        company,
        tenant: company === gamma ? otherTenant : tenant,
      })
    }
    return Object.fromEntries(users.map((user) => [user.label, user]))
  })

  async function request(
    path,
    { method = 'GET', body, cookie, requestOrigin = origin } = {}
  ) {
    const headers = { origin: requestOrigin }
    if (cookie) headers.cookie = cookie
    if (body !== undefined) headers['content-type'] = 'application/json'
    const response = await fetch(`${base}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    return {
      status: response.status,
      data: await response.json(),
      cookie: response.headers.get('set-cookie'),
    }
  }
  async function login(user) {
    const response = await request('/session', {
      method: 'POST',
      body: {
        tenant: user.tenant.slug,
        company: user.company.slug,
        email: user.email,
        password,
      },
    })
    assert.equal(response.status, 200)
    assert.match(response.cookie, /; HttpOnly; SameSite=Lax;/)
    assert.equal('password_hash' in response.data, false)
    return response.cookie.split(';')[0]
  }

  assert.equal((await request('/employees')).status, 401)
  const admin = await login(fixtures.admin)
  const other = await login(fixtures.other)
  const foreign = await login(fixtures.foreign)
  const employee = await login(fixtures.employee)
  const manager = await login(fixtures.manager)
  const finance = await login(fixtures.finance)

  const department = await request('/departments', {
    method: 'POST',
    cookie: admin,
    body: { name: 'Engineering' },
  })
  assert.equal(department.status, 201)
  const input = {
    first_name: 'Ada',
    last_name: 'Worker',
    work_email: 'ada@example.test',
    job_title: 'Engineer',
    hire_date: new Date().toISOString().slice(0, 10),
    department_id: department.data.id,
    status: 'active',
  }
  const draft = { method: 'POST', body: input }
  assert.equal(
    (
      await request('/employees', {
        ...draft,
        cookie: admin,
        requestOrigin: 'https://other.example.test',
      })
    ).status,
    403
  )
  assert.equal(
    (await request('/employees', { ...draft, cookie: employee })).status,
    403
  )
  assert.equal(
    (await request('/employees', { ...draft, cookie: other })).status,
    400
  )
  assert.equal((await request('/employees', { cookie: finance })).status, 403)
  assert.equal(
    (
      await request('/employees', {
        ...draft,
        cookie: admin,
        body: { ...input, salary: 10 },
      })
    ).status,
    400
  )

  const created = await request('/employees', { ...draft, cookie: admin })
  assert.equal(created.status, 201)
  assert.equal(
    (await request('/employees', { ...draft, cookie: admin })).status,
    409
  )
  const adminList = await request('/employees?q=worker&status=active', {
    cookie: admin,
  })
  assert.equal(adminList.data.total, 1)
  assert.equal(adminList.data.items[0].department, 'Engineering')
  for (const cookie of [other, foreign, employee, manager]) {
    assert.equal((await request('/employees', { cookie })).data.total, 0)
  }
  assert.equal((await request('/dashboard', { cookie: admin })).data.active, 1)

  const employeePath = `/employees/${created.data.id}`
  const patch = {
    method: 'PATCH',
    body: { ...input, revision: 1, status: 'inactive' },
  }
  assert.equal(
    (
      await request(employeePath, {
        ...patch,
        body: { ...patch.body, department_id: null },
        cookie: other,
      })
    ).status,
    404
  )
  assert.equal(
    (await request(employeePath, { ...patch, cookie: admin })).status,
    200
  )
  assert.equal(
    (await request(employeePath, { ...patch, cookie: admin })).status,
    409
  )
  assert.equal(
    (await request('/dashboard', { cookie: admin })).data.inactive,
    1
  )

  await owner.query('UPDATE hr.employees SET user_id = $1 WHERE id = $2', [
    fixtures.employee.id,
    created.data.id,
  ])
  const {
    rows: [managerRecord],
  } = await owner.query(
    `INSERT INTO hr.employees (tenant_id, company_id, user_id, first_name, last_name, work_email, job_title, hire_date)
     VALUES ($1,$2,$3,'Team','Manager','manager@example.test','Manager',current_date) RETURNING id`,
    [
      fixtures.manager.company.tenant_id,
      fixtures.manager.company.id,
      fixtures.manager.id,
    ]
  )
  await owner.query('UPDATE hr.employees SET manager_id = $1 WHERE id = $2', [
    managerRecord.id,
    created.data.id,
  ])
  assert.equal(
    (await request('/employees', { cookie: employee })).data.total,
    1
  )
  assert.equal((await request('/employees', { cookie: manager })).data.total, 2)
  assert.equal(
    (await app.query('SELECT id FROM hr.employees')).rowCount,
    0,
    'RLS denies unscoped queries'
  )
  const visibleToOtherCompany = await transaction(
    app,
    {
      tenant_id: fixtures.other.company.tenant_id,
      company_id: fixtures.other.company.id,
    },
    async (db) => {
      const result = await db.query(
        'SELECT id FROM hr.employees WHERE id = $1',
        [created.data.id]
      )
      return result.rowCount
    }
  )
  assert.equal(visibleToOtherCompany, 0)
  const contractsPath = `${employeePath}/contracts`
  const starts = new Date(Date.now() - 86400000 * 10).toISOString().slice(0, 10)
  const ends = new Date(Date.now() + 86400000 * 10).toISOString().slice(0, 10)
  const contract = {
    reference: 'Contract-A',
    kind: 'fixed_term',
    starts_on: starts,
    ends_on: ends,
  }
  const addContract = { method: 'POST', body: contract }
  assert.equal(
    (await request(contractsPath, { ...addContract, cookie: employee })).status,
    403
  )
  assert.equal(
    (await request(contractsPath, { ...addContract, cookie: foreign })).status,
    404
  )
  assert.equal(
    (await request(contractsPath, { ...addContract, cookie: admin })).status,
    201
  )
  assert.equal(
    (
      await request(contractsPath, {
        ...addContract,
        body: { ...contract, reference: 'Overlap' },
        cookie: admin,
      })
    ).status,
    409
  )
  assert.equal((await request(contractsPath, { cookie: manager })).status, 403)
  assert.equal(
    (await request(contractsPath, { cookie: employee })).data[0].reference,
    'Contract-A'
  )
  assert.equal(
    (await request('/dashboard', { cookie: admin })).data.expiring_contracts,
    1
  )
  const audit = await owner.query(
    'SELECT action FROM hr.audit_events WHERE resource_id = $1 ORDER BY id',
    [created.data.id]
  )
  assert.deepEqual(
    audit.rows.map(({ action }) => action),
    ['employee.created', 'employee.updated', 'contracts.viewed']
  )
  assert.equal(
    (await request('/session/logout', { method: 'POST', cookie: admin }))
      .status,
    200
  )
  assert.equal((await request('/session', { cookie: admin })).status, 401)

  const operatorAdmin = await login(fixtures.admin)
  const memberEmail = `provisioned-${key}@example.test`
  const newRecord = await request('/employees', {
    method: 'POST',
    cookie: operatorAdmin,
    body: { ...input, work_email: memberEmail },
  })
  assert.equal(newRecord.status, 201)
  await promisify(execFile)(process.execPath, ['server/member.mjs'], {
    env: {
      ...process.env,
      DATABASE_ADMIN_URL: ownerUrl,
      HR_TENANT_SLUG: fixtures.admin.tenant.slug,
      HR_COMPANY_SLUG: fixtures.admin.company.slug,
      HR_MEMBER_EMAIL: memberEmail,
      HR_MEMBER_PASSWORD: password,
      HR_MEMBER_ROLE: 'employee',
      HR_EMPLOYEE_ID: newRecord.data.id,
      HR_MANAGER_ID: managerRecord.id,
    },
  })
  const provisioned = await login({ ...fixtures.admin, email: memberEmail })
  const self = await request('/employees', { cookie: provisioned })
  assert.deepEqual(
    self.data.items.map(({ id }) => id),
    [newRecord.data.id]
  )
  assert.equal((await request('/employees', { cookie: manager })).data.total, 3)
  await t.test(
    'leave balances and approvals are scoped and transactionally consistent',
    async () => {
      const post = (path, cookie, body) =>
        request(path, { method: 'POST', cookie, body })
      const patch = (id, cookie, status) =>
        request(`/leave/requests/${id}`, {
          method: 'PATCH',
          cookie,
          body: { status },
        })
      assert.equal(
        (await post('/leave/types', provisioned, { name: 'Annual leave' }))
          .status,
        403
      )
      const type = await post('/leave/types', operatorAdmin, {
        name: 'Annual leave',
      })
      assert.equal(type.status, 201)
      const allocation = {
        employee_id: newRecord.data.id,
        type_id: type.data.id,
        year: 2030,
        days: 3,
      }
      assert.equal(
        (await post('/leave/allocations', other, allocation)).status,
        404
      )
      assert.equal(
        (await post('/leave/allocations', operatorAdmin, allocation)).status,
        201
      )

      const apply = (starts_on, ends_on) =>
        post('/leave/requests', provisioned, {
          type_id: type.data.id,
          starts_on,
          ends_on,
        })
      const competing = await Promise.all([
        apply('2030-07-01', '2030-07-02'),
        apply('2030-07-03', '2030-07-04'),
      ])
      assert.deepEqual(
        competing.map((entry) => entry.status).sort(),
        [201, 409]
      )
      const created = competing.find((entry) => entry.status === 201)
      const balance = async () =>
        (await request('/leave/balances?year=2030', { cookie: provisioned }))
          .data.balances[0]
      assert.equal((await balance()).available, 1)
      assert.equal((await balance()).pending, 2)
      assert.equal(
        (await request('/dashboard', { cookie: manager })).data.pending_leave,
        1
      )
      assert.equal(
        (
          await post('/leave/allocations', operatorAdmin, {
            ...allocation,
            days: 1,
          })
        ).status,
        409
      )
      assert.equal(
        (await request('/leave/review?year=2030', { cookie: provisioned }))
          .status,
        403
      )
      assert.equal(
        (await request('/leave/review?year=2030', { cookie: other })).data.items
          .length,
        0
      )
      assert.equal(
        (await request('/leave/review?year=2030', { cookie: manager })).data
          .items.length,
        1
      )
      assert.equal(
        (await patch(created.data.id, provisioned, 'approved')).status,
        403
      )
      assert.equal(
        (await patch(created.data.id, other, 'approved')).status,
        404
      )
      assert.equal(
        (await patch(created.data.id, manager, 'approved')).status,
        200
      )
      assert.equal(
        (await patch(created.data.id, manager, 'rejected')).status,
        409
      )
      assert.equal((await balance()).approved, 2)
      const overlappingDate =
        competing[0].status === 201 ? '2030-07-01' : '2030-07-03'
      assert.equal((await apply(overlappingDate, overlappingDate)).status, 409)
      const extra = await apply('2030-07-05', '2030-07-05')
      assert.equal(extra.status, 201)
      assert.equal((await balance()).available, 0)
      assert.equal(
        (await patch(extra.data.id, provisioned, 'withdrawn')).status,
        200
      )
      assert.equal((await balance()).available, 1)
      assert.equal(
        (await app.query('SELECT id FROM hr.leave_requests')).rowCount,
        0
      )
      const eventRows = await owner.query(
        'SELECT action FROM hr.audit_events WHERE resource_id = $1 ORDER BY id',
        [created.data.id]
      )
      assert.deepEqual(
        eventRows.rows.map(({ action }) => action),
        ['leave.submitted', 'leave.approved']
      )
    }
  )
  await t.test(
    'attendance allows employees to clock their own time and managers to view only their team',
    async () => {
      const clockIn = (cookie) =>
        request('/attendance/clock-in', { method: 'POST', cookie, body: {} })
      const clockOut = (cookie, id) =>
        request('/attendance/clock-out', {
          method: 'POST',
          cookie,
          body: { entry_id: id },
        })
      assert.equal(
        (await clockIn(employee)).status,
        403,
        'Inactive employee cannot start work'
      )
      const competing = await Promise.all([
        clockIn(provisioned),
        clockIn(provisioned),
      ])
      assert.deepEqual(
        competing.map((entry) => entry.status).sort(),
        [201, 409]
      )
      const open = competing.find((entry) => entry.status === 201)
      const id = open.data.id
      assert.equal(
        (await request('/dashboard', { cookie: manager })).data.clocked_in,
        1
      )
      assert.equal(
        (await request('/attendance/entries', { cookie: provisioned })).data
          .open_entry.id,
        id
      )
      assert.equal(
        (await request('/attendance/team', { cookie: manager })).data.items[0]
          .id,
        id
      )
      assert.equal(
        (await request('/attendance/team', { cookie: foreign })).data.items
          .length,
        0
      )
      assert.equal(
        (await request('/attendance/team', { cookie: provisioned })).status,
        403
      )
      assert.equal((await clockOut(manager, id)).status, 409)
      assert.equal((await clockOut(provisioned, id)).status, 201)
      assert.equal((await clockOut(provisioned, id)).status, 409)
      const history = (
        await request('/attendance/entries', { cookie: provisioned })
      ).data
      assert.equal(history.open_entry, null)
      assert.ok(
        Date.parse(history.items[0].ended_at) >=
          Date.parse(history.items[0].started_at)
      )
      assert.equal(
        (
          await request('/attendance/entries?through=2000-01-01', {
            cookie: provisioned,
          })
        ).data.items.length,
        0
      )
      assert.equal(
        (await app.query('SELECT id FROM hr.attendance_entries')).rowCount,
        0
      )
    }
  )
})
