/**
 * Translation audit. Run: pnpm i18n:check
 *  - every UI string must exist in the Italian and Albanian dictionaries;
 *  - user-visible literals must go through <T>, tr()/trf() or a translating primitive;
 *  - dictionaries must have identical keys.
 * Exit code 1 when anything is missing.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'
import { Buffer } from 'node:buffer'
import { RESOURCES, MODULES } from '../shared/resources.mjs'

const load = async (path) => {
  const js = ts.transpileModule(readFileSync(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText
  return Object.values(await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64')))[0]
}
const it = await load('src/features/hrms/i18n/it.ts')
const sq = await load('src/features/hrms/i18n/sq.ts')

const roots = ['src/features/hrms', 'src/features/settings', 'src/components/command-menu.tsx']
const files = []
const walk = (p) => {
  if (statSync(p).isDirectory()) readdirSync(p).forEach((n) => walk(join(p, n)))
  else if (/\.tsx?$/.test(p) && !/\.test\.|\/i18n\/|kit\/i18n\.tsx$/.test(p)) files.push(p)
}
roots.forEach(walk)

// Components that translate these props themselves.
const translating = {
  PageHeader: ['title', 'description'],
  Section: ['title', 'description'],
  EmptyState: ['title', 'description'],
  StatCard: ['label', 'hint'],
  Select: ['label', 'placeholder'],
  ModuleTabs: ['title', 'description'],
  ContentSection: ['title', 'desc'],
  ResourceTable: ['title', 'description', 'createLabel'],
  RecordDialog: ['title'],
  DocumentList: ['title'],
  AuthShell: ['title', 'description'],
}
const textAttrs = new Set(['title', 'description', 'label', 'placeholder', 'aria-label', 'alt', 'desc', 'confirmText', 'hint', 'createLabel', 'emptyText', 'cancelBtnText'])
const looksUi = (s) => /^[A-Z][^{}<>]*[a-z]/.test(s.trim()) && s.trim().length > 1

const used = new Map() // text -> places
const unwrapped = []
const add = (text, where) => {
  const key = text.replace(/\s+/g, ' ').trim()
  if (!key) return
  used.set(key, [...(used.get(key) ?? []), where])
}

for (const file of files) {
  const src = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const at = (n) => `${file}:${src.getLineAndCharacterOfPosition(n.getStart()).line + 1}`
  const visit = (n, parentTag) => {
    let tag = parentTag
    if (ts.isJsxElement(n)) tag = n.openingElement.tagName.getText()
    if (ts.isJsxText(n)) {
      const text = n.getText().replace(/\s+/g, ' ').trim()
      if (/[A-Za-z]{2}/.test(text) && parentTag !== 'T' && !/^(code|kbd|style|script)$/.test(parentTag ?? '')) unwrapped.push(`${at(n)}  text "${text}"`)
      if (parentTag === 'T') add(text, at(n))
    }
    if (ts.isJsxAttribute(n) && n.initializer && ts.isStringLiteral(n.initializer)) {
      const name = n.name.getText()
      const owner = n.parent.parent.tagName.getText()
      const text = n.initializer.text
      if (textAttrs.has(name) && looksUi(text)) {
        if (translating[owner]?.includes(name)) add(text, at(n))
        else unwrapped.push(`${at(n)}  <${owner} ${name}="${text}">`)
      }
    }
    if (ts.isCallExpression(n)) {
      const fn = n.expression.getText()
      const first = n.arguments[0]
      if (/^(tr|trf|t)$/.test(fn) && first && (ts.isStringLiteral(first) || ts.isNoSubstitutionTemplateLiteral(first))) add(first.text, at(n))
      else if (/^toast\.(success|error|info|warning)$/.test(fn) && first && ts.isStringLiteral(first)) unwrapped.push(`${at(n)}  ${fn}("${first.text}")`)
    }
    // Object properties that feed translating components: { label: 'X' } tab/column/widget definitions.
    if (ts.isPropertyAssignment(n) && ts.isStringLiteral(n.initializer) && /^(label|title|description|hint|group)$/.test(n.name.getText()) && looksUi(n.initializer.text)) add(n.initializer.text, at(n))
    ts.forEachChild(n, (c) => visit(c, tag))
  }
  visit(src)
}

// Strings that come from the shared resource model.
const ACRONYMS = /\b(hr|id|cv|kpi|ceo|cfo|vat|iban|ip|mfa|pto)\b/gi
const human = (v) =>
  v
    .replaceAll('_', ' ')
    .replace(/^./, (c) => c.toUpperCase())
    .replace(ACRONYMS, (m) => m.toUpperCase())
for (const r of RESOURCES) {
  add(r.label, `resource ${r.kind}`)
  add(r.plural, `resource ${r.kind}`)
  r.statuses.forEach((s) => add(human(s), `status of ${r.kind}`))
  r.actions.forEach((a) => add(a.label, `action of ${r.kind}`))
  r.fields.forEach((f) => {
    add(f.label, `field of ${r.kind}`)
    f.options?.filter(Boolean).forEach((o) => add(human(o), `option of ${r.kind}.${f.label}`))
  })
}
Object.values(MODULES).forEach((m) => add(m, 'module'))

const missing = (dict) => [...used.keys()].filter((k) => !(k in dict))
const mIt = missing(it)
const mSq = missing(sq)
const onlyIt = Object.keys(it).filter((k) => !(k in sq))
const onlySq = Object.keys(sq).filter((k) => !(k in it))
const same = Object.entries(it).filter(([k, v]) => v === k && k.length > 12).length

console.log(`strings in use: ${used.size}`)
console.log(`missing Italian: ${mIt.length}   missing Albanian: ${mSq.length}`)
console.log(`keys only in Italian: ${onlyIt.length}   only in Albanian: ${onlySq.length}`)
console.log(`not translated by any mechanism: ${unwrapped.length}`)
if (process.argv.includes('--list')) {
  mIt.forEach((k) => console.log('MISSING it/sq:', JSON.stringify(k)))
  unwrapped.forEach((u) => console.log('UNWRAPPED:', u))
  onlyIt.forEach((k) => console.log('only it:', k))
  onlySq.forEach((k) => console.log('only sq:', k))
}
void same
if (mIt.length || mSq.length || onlyIt.length || onlySq.length || unwrapped.length) process.exit(1)
