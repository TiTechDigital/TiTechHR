// Browser smoke test: signs in as each role and opens every page that role's sidebar offers.
// Fails on console errors, uncaught exceptions and failed API calls.
//   NODE_PATH=$(npm root -g) node e2e/smoke.cjs        (API + Vite dev server running)
const { chromium } = require('playwright')

const origin = process.env.E2E_ORIGIN || 'http://localhost:3000'
const rolePassword = process.env.E2E_PASSWORD || 'e2e-password-12345'
const users = [
  ['admin@example.com', process.env.E2E_ADMIN_PASSWORD || 'correct-horse-battery-1'],
  ['hr_manager@demo.test', rolePassword],
  ['hr_employee@demo.test', rolePassword],
  ['payroll_manager@demo.test', rolePassword],
  ['finance_manager@demo.test', rolePassword],
  ['recruiter@demo.test', rolePassword],
  ['elena@demo.test', 'elena-password-1234'],
  ['marco@demo.test', 'marco-password-1234'],
]
const always = ['/settings', '/settings/security', '/settings/appearance', '/notifications']

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.E2E_CHROMIUM || undefined })
  let failures = 0
  for (const [email, password] of users) {
    const context = await browser.newContext({ viewport: { width: 1400, height: 900 } })
    const page = await context.newPage()
    let errors = []
    page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text().slice(0, 200)}`))
    page.on('pageerror', (e) => errors.push(`exception: ${e.message.slice(0, 200)}`))
    page.on('response', (r) => {
      if (r.url().includes('/api/') && r.status() >= 400) errors.push(`${r.status()} ${new URL(r.url()).pathname}`)
    })
    await page.goto(`${origin}/sign-in`)
    await page.getByLabel('Tenant code').fill('titech')
    await page.getByLabel('Company code').fill('demo')
    await page.getByLabel('Work email').fill(email)
    await page.locator('#password').fill(password)
    await page.getByRole('button', { name: /sign in/i }).click()
    try {
      await page.waitForURL(`${origin}/`, { timeout: 15000 })
    } catch {
      console.log(`${email.padEnd(30)} SIGN-IN FAILED (user missing? run e2e/seed-roles.mjs)`)
      failures++
      await context.close()
      continue
    }
    await page.waitForLoadState('networkidle')
    const links = await page.$$eval('[data-sidebar="menu-button"][href], [data-sidebar="menu-sub-button"][href]', (els) =>
      els.map((e) => e.getAttribute('href'))
    )
    const targets = [...new Set([...links, ...always])]
    const bad = []
    for (const path of targets) {
      errors = []
      await page.goto(origin + path)
      await page.waitForLoadState('networkidle')
      await page.waitForTimeout(250)
      const h1 = (await page.locator('h1').first().textContent().catch(() => '')) || ''
      if (!h1.trim() || /not found|error/i.test(h1)) errors.push(`bad heading "${h1.trim()}"`)
      if (errors.length) bad.push(`${path}: ${errors.slice(0, 3).join('; ')}`)
    }
    // Global search palette opens with Ctrl+K and lists pages.
    await page.goto(origin + '/')
    await page.waitForLoadState('networkidle')
    await page.waitForTimeout(1500)
    await page.keyboard.press('Control+k')
    const palette = await page.getByRole('dialog').getByText(/Dashboard|Cruscotto/).first().isVisible().catch(() => false)
    if (!palette) bad.push('search palette did not open')
    failures += bad.length
    console.log(`${email.padEnd(30)} ${String(targets.length).padStart(2)} pages  ${bad.length ? 'FAIL' : 'ok'}`)
    bad.forEach((b) => console.log('   ' + b))
    await context.close()
  }
  await browser.close()
  if (failures) process.exit(1)
}
main()
