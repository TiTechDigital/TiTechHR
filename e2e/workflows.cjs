// Critical business workflows driven through the real UI, with backend permission checks.
//   E2E_CHROMIUM=/opt/pw-browsers/chromium node e2e/workflows.cjs
// Needs: API + Vite running, demo data (e2e/seed-demo.mjs), role users (e2e/seed-roles.mjs).
const lib = require('./lib.cjs')
const { origin, launch, newSession, signIn, go, settle, sql, totp, apiLogin, apiCall, step, summary, rolePassword } = lib

const run = Date.now().toString(36)
const person = { first: 'Test', last: `Person${run}`, email: `person.${run}@demo.test` }
const candidate = { name: `Candidate ${run}`, email: `cand.${run}@example.test` }
const hired = { email: `hired.${run}@demo.test` }
const newUser = { email: `new.user.${run}@demo.test`, password: `Init-pass-${run}-1234`, next: `Changed-pass-${run}-5678` }
const mfaPass = `Mfa-pass-${run}-1234`

const noProblems = (page) => {
  if (page.problems.length) throw new Error(`problems: ${page.problems.slice(0, 3).join(' | ')}`)
}
const dialog = (page) => page.getByRole('dialog')
// First *visible* match (hidden <option> elements with the same text must not satisfy the check).
const see = (page, text, timeout = 8000) => page.getByText(text).filter({ visible: true }).first().waitFor({ timeout })
const rowOf = (page, text) => page.getByRole('row').filter({ hasText: text }).first()

async function as(browser, email, password, viewport) {
  const s = await newSession(browser, viewport)
  await signIn(s.page, email, password)
  return s
}

async function main() {
  const browser = await launch()
  sql('DELETE FROM hr.sign_in_limits') // many sign-ins from one address trip the brute-force limiter
  // Repeatable runs: clear what earlier runs of this file created for the shared demo users.
  sql("DELETE FROM hr.records WHERE data->>'merchant' = 'e2e-merchant'")
  sql(`DELETE FROM hr.records WHERE kind = 'leave_request' AND owner_employee_id IN (SELECT id FROM hr.employees WHERE work_email = 'marco.bianchi@demo.test')`)
  sql(`DELETE FROM hr.records WHERE kind = 'attendance_entry' AND owner_employee_id IN (SELECT e.id FROM hr.employees e WHERE e.work_email = 'marco.bianchi@demo.test')`)

  // ---------- HR manager: employee, contract, onboarding ----------
  console.log('\nHR manager')
  const hr = await as(browser, 'hr_manager@demo.test', rolePassword)
  await step('1. Employee creation', async () => {
    await go(hr.page, '/employees')
    await hr.page.getByRole('button', { name: /add employee/i }).first().click()
    await hr.page.locator('#first_name').fill(person.first)
    await hr.page.locator('#last_name').fill(person.last)
    await hr.page.locator('#work_email').fill(person.email)
    await hr.page.locator('#job_title').fill('QA Analyst')
    await hr.page.locator('#hire_date').fill('2026-12-01')
    await hr.page.getByRole('button', { name: /save employee/i }).click()
    await dialog(hr.page).waitFor({ state: 'detached', timeout: 8000 })
    await hr.page.getByPlaceholder(/search name/i).fill(person.last)
    await see(hr.page, person.last)
    noProblems(hr.page)
  })
  await step('2. Employee contract creation, amendment and termination', async () => {
    await hr.page.getByRole('link', { name: new RegExp(person.last) }).first().click()
    await hr.page.waitForURL(/employees\//)
    await hr.page.getByRole('tab', { name: /contracts/i }).click()
    await hr.page.getByRole('button', { name: /add contract/i }).click()
    await hr.page.locator('#reference').fill(`CT-${run}`)
    await hr.page.locator('#starts_on').fill('2026-12-01')
    await hr.page.getByRole('button', { name: /save contract/i }).click()
    await see(hr.page, `CT-${run}`)
    await hr.page.getByRole('button', { name: /^amend$/i }).first().click()
    await hr.page.locator('#reference').fill(`CT-${run}-B`)
    await hr.page.getByRole('button', { name: /save contract/i }).click()
    await see(hr.page, `CT-${run}-B`)
    await hr.page.getByRole('button', { name: /^terminate$/i }).first().click()
    await hr.page.locator('#terminated_on').fill('2026-12-31')
    await hr.page.locator('#reason').fill('e2e termination')
    await hr.page.getByRole('button', { name: /terminate contract/i }).click()
    await see(hr.page, /e2e termination/)
    noProblems(hr.page)
  })
  await step('3. Employee onboarding checklist', async () => {
    await go(hr.page, '/lifecycle')
    await hr.page.getByRole('button', { name: /start onboarding/i }).first().click()
    await dialog(hr.page).locator('select').first().selectOption({ label: `${person.first} ${person.last}` })
    await dialog(hr.page).getByRole('button', { name: /^start/i }).click()
    await dialog(hr.page).waitFor({ state: 'detached', timeout: 8000 })
    await see(hr.page, /Welcome|documents|Collect|equipment/i)
    const n = sql(`SELECT count(*) FROM hr.records r JOIN hr.employees e ON e.id = r.owner_employee_id WHERE r.kind = 'checklist_task' AND e.last_name = '${person.last}'`)
    if (Number(n) < 3) throw new Error(`expected onboarding tasks, found ${n}`)
    noProblems(hr.page)
  })
  await step('8. Recruitment: application through hire', async () => {
    await go(hr.page, '/recruitment?tab=candidates')
    await hr.page.getByRole('button', { name: /new candidate/i }).first().click()
    await hr.page.locator('#field-name').fill(candidate.name)
    await hr.page.locator('#field-email').fill(candidate.email)
    await hr.page.locator('#field-consent').click()
    await hr.page.getByRole('button', { name: /^save$/i }).click()
    await dialog(hr.page).waitFor({ state: 'detached', timeout: 8000 })
    await go(hr.page, '/recruitment?tab=applications')
    await hr.page.getByRole('button', { name: /new application/i }).first().click()
    await hr.page.locator('#field-candidate').selectOption({ label: candidate.name })
    await hr.page.locator('#field-opening').selectOption({ index: 1 })
    await hr.page.locator('#field-applied_on').fill('2026-12-02')
    await hr.page.getByRole('button', { name: /^save$/i }).click()
    await dialog(hr.page).waitFor({ state: 'detached', timeout: 8000 })
    // Move through the stages with the row actions, then hire from the pipeline.
    for (const stage of ['Screening', 'Interview', 'Offer']) {
      await rowOf(hr.page, candidate.name).getByRole('button', { name: /row actions|azioni/i }).click()
      await hr.page.getByRole('menuitem', { name: new RegExp(`^${stage}$`, 'i') }).click()
      await see(hr.page, new RegExp(`${stage}`, 'i'))
    }
    await go(hr.page, '/recruitment?tab=pipeline')
    await hr.page.getByRole('button', { name: /^hire$/i }).first().click()
    await dialog(hr.page).locator('input[type=email]').fill(hired.email)
    await dialog(hr.page).locator('input[type=date]').fill('2026-12-15')
    await dialog(hr.page).getByRole('button', { name: /^hire$/i }).click()
    await dialog(hr.page).waitFor({ state: 'detached', timeout: 8000 })
    const n = sql(`SELECT count(*) FROM hr.employees WHERE work_email = '${hired.email}'`)
    if (n !== '1') throw new Error('hired employee record was not created')
    noProblems(hr.page)
  })

  // ---------- Employee + manager: leave ----------
  console.log('\nEmployee and manager')
  const emp = await as(browser, 'marco@demo.test', 'marco-password-1234')
  const mgr = await as(browser, 'elena@demo.test', 'elena-password-1234')
  await step('4. Employee leave request', async () => {
    await go(emp.page, '/me?tab=leave')
    await emp.page.getByRole('button', { name: /new leave request/i }).first().click()
    await emp.page.locator('#field-leave_type').selectOption({ index: 1 })
    await emp.page.locator('#field-from_date').fill('2026-12-21')
    await emp.page.locator('#field-to_date').fill('2026-12-23')
    await emp.page.locator('#field-reason').fill('e2e-leave')
    await emp.page.getByRole('button', { name: /^save$/i }).click()
    await dialog(emp.page).waitFor({ state: 'detached', timeout: 8000 })
    await rowOf(emp.page, 'Draft').getByRole('button', { name: /row actions/i }).click()
    await emp.page.getByRole('menuitem', { name: /^submit$/i }).click()
    await see(emp.page, 'Submitted')
    noProblems(emp.page)
  })
  await step('5. Manager leave approval', async () => {
    await go(mgr.page, '/approvals')
    await see(mgr.page, /Marco/)
    await mgr.page.getByRole('button', { name: /^approve$/i }).first().click()
    await dialog(mgr.page).getByRole('button', { name: /^approve$/i }).click() // decision dialog with optional note
    await dialog(mgr.page).waitFor({ state: 'detached', timeout: 8000 })
    await settle(mgr.page, 600)
    await go(emp.page, '/me?tab=leave')
    await see(emp.page, 'Approved')
    noProblems(mgr.page)
  })
  await step('6. Attendance recording (clock in, break, clock out)', async () => {
    await go(emp.page, '/attendance')
    await emp.page.getByRole('button', { name: /^clock in$/i }).first().click()
    await emp.page.getByRole('button', { name: /^clock out$/i }).first().waitFor({ timeout: 8000 })
    await emp.page.getByRole('button', { name: /start break/i }).click()
    await emp.page.getByRole('button', { name: /end break/i }).click()
    await emp.page.getByRole('button', { name: /^clock out$/i }).first().click()
    await emp.page.getByRole('button', { name: /^clock in$/i }).first().waitFor({ timeout: 8000 })
    noProblems(emp.page)
  })
  await step('7. Expense submission and approval', async () => {
    await go(emp.page, '/expenses')
    await emp.page.getByRole('button', { name: /new expense claim/i }).first().click()
    await emp.page.locator('#field-category').selectOption({ index: 1 })
    await emp.page.locator('#field-expense_date').fill('2026-12-05')
    await emp.page.locator('#field-amount').fill('42.50')
    await emp.page.locator('#field-currency').fill('EUR')
    await emp.page.locator('#field-merchant').fill('e2e-merchant')
    await emp.page.getByRole('button', { name: /^save$/i }).click()
    await dialog(emp.page).waitFor({ state: 'detached', timeout: 8000 })
    await rowOf(emp.page, 'e2e-merchant').getByRole('button', { name: /row actions/i }).click()
    await emp.page.getByRole('menuitem', { name: /^submit$/i }).click()
    await see(emp.page, 'Submitted')
    const fin = await as(browser, 'finance_manager@demo.test', rolePassword)
    await go(fin.page, '/approvals')
    await fin.page.getByRole('button', { name: /^approve$/i }).first().click()
    await dialog(fin.page).getByRole('button', { name: /^approve$/i }).click()
    await dialog(fin.page).waitFor({ state: 'detached', timeout: 8000 })
    await settle(fin.page, 600)
    await go(emp.page, '/expenses')
    await see(emp.page, 'Approved')
    noProblems(fin.page)
    noProblems(emp.page)
    await fin.context.close()
  })
  await step('9. Employee self-service (profile, balances, payslips, requests)', async () => {
    await go(emp.page, '/me')
    await see(emp.page, /Marco/)
    for (const tab of ['personal', 'leave', 'time', 'pay', 'requests']) {
      await go(emp.page, `/me?tab=${tab}`)
      await emp.page.locator('h1').first().waitFor()
    }
    await go(emp.page, '/me?tab=personal')
    noProblems(emp.page)
  })

  // ---------- Admin: users and roles ----------
  console.log('\nAdministrator')
  const admin = await as(browser, ...lib.adminUser)
  await step('10. User creation and role assignment', async () => {
    await go(admin.page, '/admin')
    await admin.page.getByRole('button', { name: /add user/i }).click()
    await dialog(admin.page).locator('input[type=email]').fill(newUser.email)
    await dialog(admin.page).locator('input[type=password]').fill(newUser.password)
    await dialog(admin.page).locator('select').first().selectOption('recruiter')
    await dialog(admin.page).getByRole('button', { name: /create user/i }).click()
    await dialog(admin.page).waitFor({ state: 'detached', timeout: 8000 })
    await see(admin.page, newUser.email)
    // Role change through the table, then check what that role can and cannot do.
    await admin.page.getByLabel(`Role for ${newUser.email}`).selectOption('hr_employee')
    await see(admin.page, /Role updated/)
    await admin.page.getByLabel(`Role for ${newUser.email}`).selectOption('recruiter')
    await settle(admin.page, 500)
    noProblems(admin.page)
    const u = await newSession(browser)
    await signIn(u.page, newUser.email, newUser.password)
    if (!(await u.page.locator('[data-sidebar="menu-button"]').count())) {
      // Mobile: the navigation lives in an off-canvas sheet.
      await u.page.locator('[data-sidebar="trigger"]').first().click()
      await settle(u.page, 400)
    }
    const nav = (await u.page.locator('[data-sidebar="menu-button"]').allTextContents()).join('|')
    if (!/Recruitment/.test(nav)) throw new Error(`recruiter should see Recruitment: ${nav}`)
    if (/Payroll|Administration/.test(nav)) throw new Error(`recruiter must not see Payroll/Administration: ${nav}`)
    await u.context.close()
  })
  await step('Backend permissions (API refuses what the UI hides)', async () => {
    const rec = await apiLogin(newUser.email, newUser.password)
    const marco = await apiLogin('marco@demo.test', 'marco-password-1234')
    const checks = [
      ['recruiter -> payroll periods', rec.cookie, '/records/payroll_period'],
      ['recruiter -> admin members', rec.cookie, '/admin/members'],
      ['recruiter -> audit log', rec.cookie, '/audit'],
      ['employee -> admin members', marco.cookie, '/admin/members'],
      ['employee -> payroll periods', marco.cookie, '/records/payroll_period'],
      ['employee -> report', marco.cookie, '/reports/salary'],
    ]
    for (const [label, cookie, path] of checks) {
      const r = await apiCall(cookie, path)
      // Forbidden, or an empty list: out-of-scope records must never come back.
      const empty = r.status === 200 && r.body?.total === 0
      if (r.status !== 403 && !empty) throw new Error(`${label}: expected 403 or no data, got ${r.status}`)
    }
    const own = await apiCall(marco.cookie, '/records/leave_request')
    if (own.status !== 200 || own.body.items.some((i) => i.owner_name && !/Marco/.test(i.owner_name))) throw new Error('employee sees others’ leave requests')
    const create = await apiCall(rec.cookie, '/records/payroll_period', 'POST', { name: 'x', starts_on: '2026-01-01', ends_on: '2026-01-31', country: 'IT' })
    if (create.status !== 403) throw new Error(`recruiter created a payroll period: ${create.status}`)
    const forbidden = await apiCall(rec.cookie, '/admin/members', 'POST', { email: 'x@demo.test', password: 'x'.repeat(16), role: 'super_administrator' })
    if (forbidden.status !== 403) throw new Error(`recruiter created a user: ${forbidden.status}`)
  })

  // ---------- Password reset ----------
  console.log('\nAccount security')
  await step('11. Password reset by email link', async () => {
    const s = await newSession(browser)
    s.page.expected = (r) => r.url().includes('/password/') // a rejected old password is expected below
    await s.page.goto(`${origin}/forgot-password`)
    await s.page.getByLabel('Tenant code').fill('titech')
    await s.page.getByLabel('Company code').fill('demo')
    await s.page.getByLabel('Work email').fill(newUser.email)
    await s.page.getByRole('button', { name: /send reset link/i }).click()
    await see(s.page, /reset link is on its way/i)
    const body = sql(`SELECT body FROM hr.email_outbox ORDER BY created_at DESC LIMIT 1`)
    const token = /token=([a-f0-9]{64})/.exec(body)?.[1]
    if (!token) throw new Error('no reset token queued in the outbox')
    await s.page.goto(`${origin}/reset-password?token=${token}`)
    await s.page.locator('#password').fill(newUser.next)
    await s.page.locator('#confirm').fill(newUser.next)
    await s.page.getByRole('button', { name: /change password/i }).click()
    await see(s.page, /password was changed/i)
    // The link is single-use, the old password no longer works, the new one does.
    const reuse = await fetch(`${origin}/api/password/reset`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify({ token, password: newUser.next + 'x' }) })
    if (reuse.status === 200) throw new Error('reset token was reusable')
    if ((await apiLogin(newUser.email, newUser.password)).status === 200) throw new Error('old password still works')
    if ((await apiLogin(newUser.email, newUser.next)).status !== 200) throw new Error('new password rejected')
    await s.context.close()
  })
  await step('12. MFA setup, enforced challenge and verification', async () => {
    // A dedicated user so the shared demo accounts never get an authenticator.
    const adminCookie = (await apiLogin(...lib.adminUser)).cookie
    const created = await apiCall(adminCookie, '/admin/members', 'POST', { email: `mfa.${run}@demo.test`, password: mfaPass, role: 'hr_employee' })
    if (created.status >= 300) throw new Error(`could not create the MFA user: ${created.status}`)
    const s = await newSession(browser)
    await signIn(s.page, `mfa.${run}@demo.test`, mfaPass)
    await go(s.page, '/settings/security')
    await s.page.getByRole('button', { name: /set up authenticator/i }).click()
    await s.page.getByAltText(/QR code/i).waitFor()
    const secret = (await s.page.locator('code').first().textContent()).trim()
    await s.page.locator('#code').fill(totp(secret))
    await s.page.getByRole('button', { name: /^turn on$/i }).click()
    await see(s.page, /Two-factor authentication is on/i)
    s.page.expected = () => true // the wrong code below is expected to be refused
    await s.context.close()
    const t = await newSession(browser)
    t.page.expected = () => true
    await t.page.goto(`${origin}/sign-in`)
    await t.page.getByLabel('Tenant code').fill('titech')
    await t.page.getByLabel('Company code').fill('demo')
    await t.page.getByLabel('Work email').fill(`mfa.${run}@demo.test`)
    await t.page.locator('#password').fill(mfaPass)
    await t.page.getByRole('button', { name: /sign in/i }).click()
    await t.page.locator('#code').waitFor({ timeout: 8000 })
    await t.page.locator('#code').fill('000000')
    await t.page.getByRole('button', { name: /sign in/i }).click()
    await see(t.page, /invalid|not valid|incorrect|code/i)
    await t.page.locator('#code').fill(totp(secret, 1))
    await t.page.getByRole('button', { name: /sign in/i }).click()
    await t.page.waitForURL(`${origin}/`, { timeout: 10000 })
    await t.context.close()
  })

  await browser.close()
  process.exit(summary() ? 1 : 0)
}
main().catch((e) => {
  console.error(e)
  process.exit(1)
})
