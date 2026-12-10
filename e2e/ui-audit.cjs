// UI audit: responsive overflow, accessibility, contrast, keyboard focus and untranslated text.
//   E2E_CHROMIUM=/opt/pw-browsers/chromium node e2e/ui-audit.cjs [--lang it|sq] [--role admin|employee|manager] [--viewport desktop|tablet|mobile]
// Prints findings grouped by page. Exit code 1 when anything is found.
const lib = require('./lib.cjs')
const { origin, launch, newSession, signIn, settle, viewports, rolePassword, sql } = lib

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`)
  return i > 0 ? process.argv[i + 1] : fallback
}
const lang = arg('lang', 'en')
const roles = {
  admin: lib.adminUser,
  employee: ['marco@demo.test', 'marco-password-1234'],
  manager: ['elena@demo.test', 'elena-password-1234'],
}
const roleName = arg('role', 'admin')
const vpName = arg('viewport', 'desktop')

const PAGES = ['/', '/me', '/approvals', '/team', '/employees', '/organization', '/organization?tab=chart', '/documents', '/recruitment', '/recruitment?tab=pipeline', '/recruitment?tab=analytics', '/lifecycle', '/attendance', '/attendance?tab=shifts', '/attendance?tab=holidays', '/leave', '/leave?tab=calendar', '/leave?tab=allocations', '/payroll', '/payroll?tab=components', '/payroll?tab=regulatory', '/expenses', '/performance', '/training', '/assets', '/reports', '/workflow', '/workflow?tab=automation', '/admin', '/admin?tab=audit', '/notifications', '/settings', '/settings/security', '/settings/appearance', '/m/holiday']

// Runs inside the page.
function inspect({ checkLang }) {
  const out = { overflow: null, names: [], headings: 0, dupIds: [], contrast: [], english: [], imgs: [], lang: document.documentElement.lang }
  const vw = document.documentElement.clientWidth
  if (document.documentElement.scrollWidth > vw + 1) {
    const wide = [...document.querySelectorAll('body *')].filter((e) => e.getBoundingClientRect().right > vw + 1 && getComputedStyle(e).position !== 'fixed' && !e.closest('[data-radix-scroll-area-viewport], .overflow-x-auto, .overflow-auto, table, [role=dialog]')).slice(0, 3)
    out.overflow = { scroll: document.documentElement.scrollWidth, vw, culprits: wide.map((e) => `${e.tagName.toLowerCase()}.${String(e.className).slice(0, 50)}`) }
  }
  const visible = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && s.opacity !== '0' }
  const label = (e) => {
    const t = (s) => (s || '').trim()
    if (t(e.getAttribute('aria-label'))) return true
    const lb = e.getAttribute('aria-labelledby')
    if (lb && lb.split(' ').some((id) => t(document.getElementById(id)?.textContent))) return true
    if (e.labels && [...e.labels].some((l) => t(l.textContent))) return true
    if (e.closest('label') && t(e.closest('label').textContent)) return true
    if (t(e.textContent)) return true
    if (e.tagName === 'IMG' && e.hasAttribute('alt')) return true
    if (t(e.getAttribute('title'))) return true
    if (e.querySelector('svg title, img[alt]:not([alt=""])')) return true
    return false
  }
  for (const e of document.querySelectorAll('button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=tab], [role=switch], [role=checkbox], [role=combobox]')) {
    if (!visible(e) || e.closest('[aria-hidden=true]')) continue
    if (!label(e)) out.names.push(`${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''}[${e.getAttribute('role') || e.type || ''}] ${String(e.className).slice(0, 40)}`)
  }
  out.headings = [...document.querySelectorAll('h1')].filter(visible).length
  const ids = {}
  for (const e of document.querySelectorAll('[id]:not(.tsqd-parent-container *)')) ids[e.id] = (ids[e.id] || 0) + 1
  out.dupIds = Object.entries(ids).filter(([id, n]) => n > 1 && !/-cl-\d+$/.test(id)).map(([id]) => id).slice(0, 5)
  out.imgs = [...document.querySelectorAll('img')].filter((i) => !i.hasAttribute('alt')).map((i) => i.src.slice(-30))
  // Contrast
  const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  const rgba = (c) => { ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = '#000'; ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1); const d = ctx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255] }
  const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b) }
  const bgOf = (el) => { let base = [255, 255, 255]; const chain = []; for (let e = el; e; e = e.parentElement) chain.push(e); for (const e of chain.reverse()) { const c = rgba(getComputedStyle(e).backgroundColor); if (c[3] > 0) base = base.map((v, i) => c[i] * c[3] + v * (1 - c[3])) } return base }
  const seen = new Set()
  for (const e of document.querySelectorAll('body *')) {
    if (e.closest('.tsqd-parent-container, [class*=tsqd], .TanStackRouterDevtools')) continue
    if (!visible(e) || e.disabled || e.closest('[aria-disabled=true], [data-disabled], :disabled, [aria-hidden=true]')) continue
    if (/^TanStack Router$/.test(e.textContent.trim())) continue
    const own = [...e.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim().length > 1)
    if (!own.length) continue
    const s = getComputedStyle(e)
    const fg = rgba(s.color); if (fg[3] === 0) continue
    const bg = bgOf(e)
    const text = fg.slice(0, 3).map((v, i) => v * fg[3] + bg[i] * (1 - fg[3]))
    const [l1, l2] = [lum(text), lum(bg)].sort((a, b) => b - a)
    const ratio = (l1 + 0.05) / (l2 + 0.05)
    const size = parseFloat(s.fontSize), bold = Number(s.fontWeight) >= 700
    const need = size >= 24 || (size >= 18.66 && bold) ? 3 : 4.5
    if (ratio < need) { const key = `${s.color}|${s.backgroundColor}|${ratio.toFixed(2)}`; if (!seen.has(key)) { seen.add(key); out.contrast.push(`${ratio.toFixed(2)}:1 (need ${need}) "${own[0].textContent.trim().slice(0, 30)}" ${e.tagName.toLowerCase()}.${String(e.className).slice(0, 40)}`) } }
  }
  if (checkLang) {
    const words = /\b(the|and|your|you|with|from|this|that|are|not|here|will|can|save|cancel|delete|search|select|click|add|edit|new|no|none|all|yet|please|must|have|has|been|was|were|only|when|which|their|them|they|into|about|every|each|any|more|less|other|used)\b/i
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const t = n.textContent.trim()
      const el = n.parentElement
      if (t.length < 3 || !el || !visible(el) || el.closest('script, style, code, [data-user-content]')) continue
      if (/^[\d\s.,:/€%+\-–—·()#@]+$/.test(t)) continue
      if (words.test(t)) out.english.push(`${el.closest('td') ? '[cell] ' : ''}${t.slice(0, 90)}`)
    }
  }
  return out
}

async function focusCheck(page) {
  const bad = []
  await page.evaluate(() => document.activeElement?.blur())
  for (let i = 0; i < 12; i += 1) {
    await page.keyboard.press('Tab')
    const r = await page.evaluate(() => {
      const e = document.activeElement
      if (!e || e === document.body || e.tagName === 'DIV' || /tanstack query devtools/i.test(e.getAttribute('aria-label') || '')) return null
      const s = getComputedStyle(e)
      const outline = s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0
      const ring = s.boxShadow && s.boxShadow !== 'none'
      const border = e.matches('input,select,textarea') // inputs change border colour on focus
      return { ok: outline || ring || border, who: `${e.tagName.toLowerCase()} ${(e.getAttribute('aria-label') || e.textContent || '').trim().slice(0, 25)}` }
    })
    if (r && !r.ok) bad.push(r.who)
  }
  return bad
}

async function main() {
  sql('DELETE FROM hr.sign_in_limits')
  const browser = await launch()
  const { context, page } = await newSession(browser, viewports[vpName])
  await signIn(page, ...roles[roleName])
  {
    await page.evaluate(async (language) => {
      await fetch('/api/preferences', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ language }) })
    }, lang)
  }
  let total = 0
  const dark = process.argv.includes('--dark')
  for (const path of PAGES) {
    page.problems.length = 0
    const response = await page.goto(origin + path).catch(() => null)
    await settle(page, 350)
    if (dark) { await page.evaluate(() => document.documentElement.classList.add('dark')); await page.waitForTimeout(500) }
    const url = new URL(page.url())
    if (url.pathname !== path.split('?')[0]) { console.log(`${path.padEnd(32)} redirected to ${url.pathname} (no access for ${roleName})`); continue }
    const r = await page.evaluate(inspect, { checkLang: lang !== 'en' })
    const findings = []
    if (r.overflow) findings.push(`horizontal overflow ${r.overflow.scroll}>${r.overflow.vw}: ${r.overflow.culprits.join(', ')}`)
    if (r.headings !== 1) findings.push(`${r.headings} visible h1 elements`)
    if (!r.lang) findings.push('html lang missing')
    if (r.lang && r.lang !== lang) findings.push(`html lang is "${r.lang}", expected "${lang}"`)
    if (r.names.length) findings.push(`${r.names.length} controls without accessible name: ${r.names.slice(0, 3).join(' ; ')}`)
    if (r.dupIds.length) findings.push(`duplicate ids: ${r.dupIds.join(', ')}`)
    if (r.imgs.length) findings.push(`images without alt: ${r.imgs.join(', ')}`)
    if (r.contrast.length) findings.push(`${r.contrast.length} low-contrast text styles: ${r.contrast.slice(0, 3).join(' ; ')}`)
    if (r.english.length) findings.push(`${r.english.length} possibly untranslated: ${[...new Set(r.english)].slice(0, 8).join(' | ')}`)
    const focus = await focusCheck(page)
    if (focus.length) findings.push(`no visible focus on: ${[...new Set(focus)].join(', ')}`)
    if (page.problems.length) findings.push(`runtime: ${page.problems.slice(0, 3).join(' | ')}`)
    total += findings.length
    console.log(`${path.padEnd(32)} ${findings.length ? 'ISSUES' : 'ok'}`)
    findings.forEach((f) => console.log('    - ' + f))
  }
  await context.close()
  await browser.close()
  console.log(`\n${roleName}/${vpName}/${lang}${dark ? '/dark' : ''}: ${total} finding(s)`)
  process.exit(total ? 1 : 0)
}
main().catch((e) => { console.error(e); process.exit(1) })
