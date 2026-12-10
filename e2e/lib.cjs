// Shared helpers for the browser tests (Playwright). Requires the API and Vite dev server to be running.
const { chromium } = require('playwright')
const { execFileSync } = require('node:child_process')
const crypto = require('node:crypto')

const origin = process.env.E2E_ORIGIN || 'http://localhost:3000'
const adminUser = ['admin@example.com', process.env.E2E_ADMIN_PASSWORD || 'correct-horse-battery-1']
const rolePassword = process.env.E2E_PASSWORD || 'e2e-password-12345'
const ownerUrl = process.env.E2E_DATABASE_ADMIN_URL || 'postgres://hr_owner:ownerpw@localhost/titechhr'

const viewports = {
  desktop: { width: 1400, height: 900 },
  tablet: { width: 820, height: 1180 },
  mobile: { width: 390, height: 844 },
}

async function launch() {
  return chromium.launch({ executablePath: process.env.E2E_CHROMIUM || undefined })
}

/** New browser context + page that records console errors, exceptions and failed API calls. */
async function newSession(browser, viewport = viewports[process.env.E2E_VIEWPORT || 'desktop']) {
  const context = await browser.newContext({ viewport })
  const page = await context.newPage()
  page.problems = []
  pages.push(page)
  page.on('console', (m) => m.type() === 'error' && page.problems.push(`console: ${m.text().slice(0, 160)}`))
  page.on('pageerror', (e) => page.problems.push(`exception: ${e.message.slice(0, 160)}`))
  page.on('response', (r) => {
    if (r.url().includes('/api/') && r.status() >= 400 && !page.expected?.(r)) page.problems.push(`${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`)
  })
  return { context, page }
}

async function signIn(page, email, password, code) {
  await page.goto(`${origin}/sign-in`)
  await page.getByLabel('Tenant code').fill('titech')
  await page.getByLabel('Company code').fill('demo')
  await page.getByLabel('Work email').fill(email)
  await page.locator('#password').fill(password)
  await page.getByRole('button', { name: /sign in|accedi|hyr/i }).click()
  if (code) {
    await page.locator('#code').fill(code)
    await page.getByRole('button', { name: /sign in|accedi|hyr/i }).click()
  }
  await page.waitForURL(`${origin}/`, { timeout: 15000 })
  await page.waitForLoadState('networkidle')
}

/** Settle after navigation: network idle plus a short pause for React Query renders. */
async function settle(page, ms = 300) {
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(ms)
}
async function go(page, path) {
  await page.goto(origin + path)
  await settle(page)
}

function sql(query) {
  return execFileSync('psql', [ownerUrl, '-At', '-c', query], { encoding: 'utf8' }).trim()
}

// ---- TOTP (RFC 6238, SHA-1, 6 digits) for the MFA test ----
function base32Decode(text) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  let bits = ''
  for (const c of text.replace(/=+$/, '').toUpperCase()) bits += alphabet.indexOf(c).toString(2).padStart(5, '0')
  const bytes = []
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2))
  return Buffer.from(bytes)
}
function totp(secret, offsetSteps = 0) {
  const counter = Math.floor(Date.now() / 30000) + offsetSteps
  const buf = Buffer.alloc(8)
  buf.writeBigUInt64BE(BigInt(counter))
  const h = crypto.createHmac('sha1', base32Decode(secret)).update(buf).digest()
  const o = h[19] & 15
  return String(((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000)).padStart(6, '0')
}

async function apiLogin(email, password) {
  const r = await fetch(`${origin}/api/session`, {
    method: 'POST',
    headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify({ tenant: 'titech', company: 'demo', email, password }),
  })
  return { status: r.status, cookie: r.headers.get('set-cookie')?.split(';')[0] }
}
async function apiCall(cookie, path, method = 'GET', body) {
  const r = await fetch(`${origin}/api${path}`, {
    method,
    headers: { origin, 'content-type': 'application/json', cookie },
    body: body ? JSON.stringify(body) : undefined,
  })
  return { status: r.status, body: await r.json().catch(() => null) }
}

const pages = []
const results = []
async function step(name, fn) {
  const started = Date.now()
  try {
    await fn()
    results.push({ name, ok: true })
    console.log(`  PASS  ${name} (${Date.now() - started} ms)`)
  } catch (error) {
    results.push({ name, ok: false, error: String(error.message).split('\n')[0] })
    if (process.env.E2E_SHOTS) {
      for (const [i, p] of pages.entries()) await p.screenshot({ path: `${process.env.E2E_SHOTS}/fail-${name.replace(/\W+/g, '_').slice(0, 30)}-${i}.png` }).catch(() => {})
    }
    console.log(`  FAIL  ${name}\n        ${String(error.message).split('\n')[0]}\n        at ${(error.stack || '').split('\n').find((l) => /e2e\/(workflows|smoke|ui-audit)/.test(l) && !l.includes(' see ')) || ''}`)
  }
}
function summary() {
  const failed = results.filter((r) => !r.ok)
  console.log(`\n${results.length - failed.length}/${results.length} passed`)
  return failed.length
}

module.exports = { origin, adminUser, rolePassword, viewports, launch, newSession, signIn, settle, go, sql, totp, apiLogin, apiCall, step, summary, results }
