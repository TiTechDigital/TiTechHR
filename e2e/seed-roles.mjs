// Creates one user per role in the dev "demo" company so e2e/smoke.cjs can walk each role.
// Needs the API on http://localhost:3000 (via the Vite proxy) and the bootstrap admin.
const origin = process.env.E2E_ORIGIN ?? 'http://localhost:3000'
const base = `${origin}/api`
const password = process.env.E2E_PASSWORD ?? 'e2e-password-12345'
const admin = {
  tenant: 'titech',
  company: 'demo',
  email: process.env.E2E_ADMIN_EMAIL ?? 'admin@example.com',
  password: process.env.E2E_ADMIN_PASSWORD ?? 'correct-horse-battery-1',
}
const sign = await fetch(`${base}/session`, {
  method: 'POST',
  headers: { origin, 'content-type': 'application/json' },
  body: JSON.stringify(admin),
})
if (!sign.ok) throw new Error(`admin sign-in failed: ${sign.status}`)
const cookie = sign.headers.get('set-cookie').split(';')[0]
const call = async (path, method = 'GET', body) => {
  const r = await fetch(base + path, {
    method,
    headers: { origin, 'content-type': 'application/json', cookie },
    body: body ? JSON.stringify(body) : undefined,
  })
  const text = await r.text()
  if (!r.ok) throw new Error(`${method} ${path} ${r.status} ${text}`)
  return JSON.parse(text)
}
const roles = [
  'hr_manager',
  'hr_employee',
  'payroll_manager',
  'finance_manager',
  'recruiter',
  'company_administrator',
]
for (const role of roles) {
  await call('/admin/members', 'POST', {
    email: `${role}@demo.test`,
    password,
    role,
  }).catch((e) => console.log(role, e.message.slice(0, 120)))
}
console.log('roles ready; password:', password)
