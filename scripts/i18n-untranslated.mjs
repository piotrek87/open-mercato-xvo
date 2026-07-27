#!/usr/bin/env node
/*
 * Report i18n keys whose translated value is still identical to English.
 *
 * WHY THIS EXISTS
 * ---------------
 * Nothing in the stack fails when a locale file carries an English value: the key
 * exists, no "missing translation" warning fires, and the UI renders plausible
 * English text. That makes untranslated values invisible to tooling and visible
 * only to a user staring at the screen. Every framework upgrade can add new keys
 * with English placeholders, so the debt silently regrows.
 *
 * This script makes the debt countable, so an upgrade can be followed by
 * `yarn i18n:untranslated` and a short, actionable list instead of a bug report
 * from a customer three weeks later.
 *
 * WHAT IT CHECKS
 * --------------
 *  1. The APP dictionary (src/i18n/<locale>.json) — ours to fix directly.
 *     Words that are genuinely identical in Polish (Status, SKU, brand names…)
 *     live in scripts/i18n-untranslated-allowlist.json so they stop being noise.
 *  2. The PACKAGE dictionaries shipped by @open-mercato/* — not ours to edit
 *     (node_modules), so they count as covered when an app-owned override module
 *     (any src/modules/<id>/i18n/<locale>.json) supplies a different value. That
 *     is how src/modules/pl_overrides works.
 *
 * Exit code 1 when anything is uncovered, so CI can gate it.
 *
 * Usage:
 *   node scripts/i18n-untranslated.mjs                 # pl (default)
 *   node scripts/i18n-untranslated.mjs --locale de
 *   node scripts/i18n-untranslated.mjs --table         # per-module coverage table
 *   node scripts/i18n-untranslated.mjs --json          # machine-readable
 *   node scripts/i18n-untranslated.mjs --list          # print every uncovered key
 */
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs'
import { join } from 'node:path'

const args = process.argv.slice(2)
const flag = (name) => args.includes(`--${name}`)
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback
}

const LOCALE = opt('locale', 'pl')
const AS_JSON = flag('json')
const SHOW_TABLE = flag('table')
const LIST_ALL = flag('list')
const PREVIEW = Number(opt('preview', 15))

const APP_I18N = 'src/i18n'
const APP_MODULES = 'src/modules'
const PKG_ROOT = 'node_modules/@open-mercato'
const ALLOWLIST = 'scripts/i18n-untranslated-allowlist.json'

// A value is only a translation candidate when it contains words of its own.
// Placeholders are stripped first, so "{status}" or "{{count}}" (nothing to
// translate, identical in every locale by definition) never gets reported, while
// "{{count}} errors" still does.
const isTranslatable = (value) =>
  typeof value === 'string' && /[A-Za-z]{2,}/.test(value.replace(/\{\{?[^}]*\}?\}/g, ' '))

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'))

function findI18nDirs(dir, out = [], depth = 0) {
  if (depth > 7) return out
  let entries = []
  try { entries = readdirSync(dir, { withFileTypes: true }) } catch { return out }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const path = join(dir, entry.name)
    if (entry.name === 'i18n' && existsSync(join(path, 'en.json'))) out.push(path)
    else if (entry.name !== 'node_modules' && entry.name !== 'dist') findI18nDirs(path, out, depth + 1)
  }
  return out
}

/**
 * Values this app supplies through its own module dictionaries (which win over
 * package dictionaries in the merge). Deliberately keeps EVERY value, including
 * ones that would fail `isTranslatable`: a translation may legitimately be a
 * single letter ("at" -> "w"), carry no ASCII letters at all ("Error" ->
 * "Błąd"), or be empty when the wording moved into a sibling key. Coverage is
 * decided by "differs from the English source", not by how the value looks.
 */
function loadOverrideValues(locale) {
  const overrides = new Map() // key -> { module, value }
  if (!existsSync(APP_MODULES)) return overrides
  for (const moduleId of readdirSync(APP_MODULES)) {
    const path = join(APP_MODULES, moduleId, 'i18n', `${locale}.json`)
    if (!existsSync(path)) continue
    for (const [key, value] of Object.entries(readJson(path))) {
      overrides.set(key, { module: moduleId, value })
    }
  }
  return overrides
}

/** True when an app module dictionary replaces the package's English value. */
const isCovered = (overrides, key, english) => {
  const hit = overrides.get(key)
  return hit !== undefined && hit.value !== english
}

const allowlist = new Set(
  existsSync(ALLOWLIST) ? (readJson(ALLOWLIST)[LOCALE] ?? readJson(ALLOWLIST).keys ?? []) : [],
)
const overrides = loadOverrideValues(LOCALE)

// ---------------------------------------------------------------- app dictionary
const appEn = readJson(join(APP_I18N, 'en.json'))
const appTarget = readJson(join(APP_I18N, `${LOCALE}.json`))
const appStubs = []
const appAllowed = []
for (const [key, english] of Object.entries(appEn)) {
  if (!(key in appTarget) || appTarget[key] !== english || !isTranslatable(english)) continue
  if (allowlist.has(key)) appAllowed.push(key)
  else appStubs.push({ key, value: english })
}

// ------------------------------------------------------------ package dictionaries
const pkgDirs = []
if (existsSync(PKG_ROOT)) {
  for (const pkg of readdirSync(PKG_ROOT)) {
    const src = join(PKG_ROOT, pkg, 'src')
    if (existsSync(src) && statSync(src).isDirectory()) findI18nDirs(src, pkgDirs)
  }
}

const modules = []
const pkgUncovered = []
let pkgKeys = 0
let pkgStubs = 0
let pkgCovered = 0

for (const dir of pkgDirs.sort()) {
  const en = readJson(join(dir, 'en.json'))
  const path = join(dir, `${LOCALE}.json`)
  const id = dir.replace(/\\/g, '/').replace(`${PKG_ROOT}/`, '').replace(/\/i18n$/, '')
  if (!existsSync(path)) {
    modules.push({ module: id, keys: Object.keys(en).length, stubs: 'NO FILE', covered: 0, uncovered: 'NO FILE' })
    continue
  }
  const target = readJson(path)
  let stubs = 0
  let covered = 0
  const uncovered = []
  for (const [key, english] of Object.entries(en)) {
    if (!isTranslatable(english)) continue
    if (!(key in target) || target[key] !== english) continue
    stubs++
    if (isCovered(overrides, key, english) || allowlist.has(key)) covered++
    else uncovered.push({ key, value: english, module: id })
  }
  pkgKeys += Object.keys(en).length
  pkgStubs += stubs
  pkgCovered += covered
  pkgUncovered.push(...uncovered)
  if (stubs > 0) modules.push({ module: id, keys: Object.keys(en).length, stubs, covered, uncovered: uncovered.length })
}

// ------------------------------------------------------------------------ output
if (AS_JSON) {
  console.log(JSON.stringify({
    locale: LOCALE,
    app: { stubs: appStubs, allowlisted: appAllowed.length },
    packages: { keys: pkgKeys, stubs: pkgStubs, covered: pkgCovered, uncovered: pkgUncovered },
  }, null, 2))
  process.exit(appStubs.length || pkgUncovered.length ? 1 : 0)
}

const pct = (part, whole) => (whole === 0 ? '0.0' : ((part / whole) * 100).toFixed(1))

console.log(`\ni18n untranslated report — locale "${LOCALE}"\n${'='.repeat(46)}`)
console.log(`\nAPP dictionary (${APP_I18N}/${LOCALE}.json)`)
console.log(`  keys:            ${Object.keys(appEn).length}`)
console.log(`  same as English: ${appStubs.length} (allowlisted invariants: ${appAllowed.length})`)

console.log(`\nPACKAGE dictionaries (@open-mercato/*, ${pkgDirs.length} files)`)
console.log(`  keys:            ${pkgKeys}`)
console.log(`  same as English: ${pkgStubs} (${pct(pkgStubs, pkgKeys)}%)`)
console.log(`  covered by app override modules: ${pkgCovered}`)
console.log(`  UNCOVERED (leaks English to users): ${pkgUncovered.length}`)

if (SHOW_TABLE && modules.length) {
  console.log('')
  console.table(modules)
}

const preview = (items) => {
  const shown = LIST_ALL ? items : items.slice(0, PREVIEW)
  for (const item of shown) console.log(`    ${item.module ? item.module + ' :: ' : ''}${item.key} = ${item.value}`)
  if (!LIST_ALL && items.length > shown.length) {
    console.log(`    … ${items.length - shown.length} more (use --list to print all)`)
  }
}

if (appStubs.length) {
  console.log(`\n  ✗ APP dictionary has ${appStubs.length} untranslated value(s):`)
  preview(appStubs)
  console.log(`\n    Fix: translate them in ${APP_I18N}/${LOCALE}.json, or add genuinely`)
  console.log(`    identical words (Status, SKU, brand names) to ${ALLOWLIST}.`)
}

if (pkgUncovered.length) {
  const byModule = new Map()
  for (const item of pkgUncovered) byModule.set(item.module, (byModule.get(item.module) ?? 0) + 1)
  console.log(`\n  ✗ ${pkgUncovered.length} package key(s) not covered by any app override module:`)
  for (const [id, count] of [...byModule.entries()].sort((a, b) => b[1] - a[1])) {
    console.log(`    ${String(count).padStart(5)}  ${id}`)
  }
  console.log('')
  preview(pkgUncovered)
  console.log(`\n    Fix: add the translations to an app override module loaded AFTER core`)
  console.log(`    (see src/modules/pl_overrides) — the dictionary merge is module > app,`)
  console.log(`    so ${APP_I18N}/${LOCALE}.json cannot override a package value.`)
  console.log(`    Then upstream them so the override can eventually be dropped.`)
}

if (!appStubs.length && !pkgUncovered.length) {
  console.log(`\n  ✓ nothing untranslated for "${LOCALE}".`)
}

console.log('')
process.exit(appStubs.length || pkgUncovered.length ? 1 : 0)
