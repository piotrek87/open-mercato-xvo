#!/usr/bin/env node
/*
 * Translate SEEDED DATA labels to Polish.
 *
 * WHY THIS EXISTS
 * ---------------
 * Two kinds of user-visible text in this app are database rows, not i18n keys, so
 * no dictionary or override module can reach them:
 *
 *  1. `customer_dictionary_entries` — the option lists behind Branża, Źródło,
 *     Status, Etap cyklu życia, Etap lejka, role na firmie (BUDGET HOLDER…),
 *     typy aktywności and typy adresów. Seeded in English by
 *     @open-mercato/core (customers/cli.ts).
 *  2. `custom_field_defs` — labels and descriptions of custom fields, seeded from
 *     customFieldDefaults.ts and the per-module demo data.
 *
 * The seeders run again on `mercato init` and for every new tenant, which is why
 * this is a re-runnable script in the repo rather than a one-off UPDATE: run it
 * after any (re)seed and the labels are Polish again.
 *
 * SAFETY
 * ------
 * Every mapping declares the English source it expects. An UPDATE only fires when
 * the stored value still equals that source, so the script is idempotent and never
 * overwrites a label a user edited by hand. Select OPTION values (at_risk,
 * economic_buyer, …) are deliberately untouched: those are stored values, and
 * rewriting them would corrupt existing records.
 *
 * Dry-run by default — it prints what it would change. Pass --apply to write.
 *
 * Usage:
 *   node scripts/i18n-seed-labels-pl.mjs            # dry run
 *   node scripts/i18n-seed-labels-pl.mjs --apply    # write
 *   node scripts/i18n-seed-labels-pl.mjs --apply --verbose
 */
import { readFileSync } from 'node:fs'
import pg from 'pg'

const args = process.argv.slice(2)
const APPLY = args.includes('--apply')
const VERBOSE = args.includes('--verbose')

const MAP_FILE = 'scripts/i18n-seed-labels-pl.json'
const map = JSON.parse(readFileSync(MAP_FILE, 'utf8'))

function resolveConnectionString() {
  // Same env the app uses; read straight from .env so the script works without a
  // dotenv dependency and without the Next.js runtime.
  const fromEnv = process.env.DATABASE_URL
  if (fromEnv) return fromEnv
  try {
    for (const line of readFileSync('.env', 'utf8').split(/\r?\n/)) {
      const match = /^\s*DATABASE_URL\s*=\s*(.+?)\s*$/.exec(line)
      if (match) return match[1].replace(/^["']|["']$/g, '')
    }
  } catch { /* no .env — fall through */ }
  return null
}

const connectionString = resolveConnectionString()
if (!connectionString) {
  console.error('DATABASE_URL not found (checked the environment and .env).')
  process.exit(1)
}

const client = new pg.Client({ connectionString })
await client.connect()

let totalChanged = 0
let totalAlready = 0
const skipped = []

async function run(label, sql, params) {
  const result = await client.query(sql, params)
  return result.rowCount ?? 0
}

// ----------------------------------------------------- sales pipelines and stages
// The deal detail stepper and the "Etapy lejka" settings page read these tables, not
// the dictionary — pipelines and their stages are fully user-defined data (rename,
// reorder, add your own, multiple pipelines), seeded in English by core.
async function patchNamedRows(table, translations, label = `${table}.name`) {
  console.log(`\n${label}`)
  for (const [from, to] of Object.entries(translations)) {
    const pending = await client.query(
      `select count(*)::int as n from ${table} where name = $1`, [from],
    )
    const already = await client.query(
      `select count(*)::int as n from ${table} where name = $1`, [to],
    )
    totalAlready += already.rows[0].n

    if (pending.rows[0].n === 0) {
      if (already.rows[0].n === 0) skipped.push(`${table}: "${from}" (no matching row)`)
      continue
    }
    if (!APPLY) {
      console.log(`  would update ${pending.rows[0].n}× "${from}" → "${to}"`)
      totalChanged += pending.rows[0].n
      continue
    }
    const n = await run(from,
      `update ${table} set name = $2, updated_at = now() where name = $1`,
      [from, to])
    totalChanged += n
    if (VERBOSE) console.log(`  ${n}× "${from}" → "${to}"`)
  }
}

await patchNamedRows('customer_pipelines', map.pipelines ?? {})
await patchNamedRows('customer_pipeline_stages', map.pipelineStages ?? {})
// Corrections to Polish names that are already Polish but wrong (typos, mistranslations)
// someone entered by hand in the UI. Same match-the-expected-source rule applies, so a
// name we do not recognise is still left alone.
await patchNamedRows(
  'customer_pipeline_stages',
  map.pipelineStageCorrections ?? {},
  "customer_pipeline_stages.name (corrections)",
)

// ------------------------------------------------------------ dictionary entries
console.log('\ncustomer_dictionary_entries')
for (const [id, entry] of Object.entries(map.dictionaryLabels)) {
  const [kind, value] = id.split('::')
  const already = await client.query(
    'select count(*)::int as n from customer_dictionary_entries where kind = $1 and value = $2 and label = $3',
    [kind, value, entry.to],
  )
  // `from` is normally the English seed value. It may also be a LIST, so that a known-bad
  // Polish label typed by hand in the UI can be corrected as well — e.g. churned was
  // labelled "Mieszany" ("mixed") on one environment, which is a mistranslation of churn
  // (customer lost). Only the listed sources are ever rewritten; anything else is left
  // alone, so genuine manual wording still survives.
  const sources = Array.isArray(entry.from) ? entry.from : [entry.from]
  totalAlready += already.rows[0].n

  let matchedSource = null
  let pendingCount = 0
  for (const source of sources) {
    const pending = await client.query(
      'select count(*)::int as n from customer_dictionary_entries where kind = $1 and value = $2 and label = $3',
      [kind, value, source],
    )
    if (pending.rows[0].n > 0) {
      matchedSource = source
      pendingCount = pending.rows[0].n
      break
    }
  }

  if (matchedSource === null) {
    if (already.rows[0].n === 0) {
      skipped.push(`${id} (no row with label ${sources.map((s) => `"${s}"`).join(' or ')})`)
    }
    continue
  }

  if (!APPLY) {
    console.log(`  would update ${pendingCount}× ${kind}/${value}: "${matchedSource}" → "${entry.to}"`)
    totalChanged += pendingCount
    continue
  }
  const n = await run(id,
    'update customer_dictionary_entries set label = $4, updated_at = now() where kind = $1 and value = $2 and label = $3',
    [kind, value, matchedSource, entry.to])
  totalChanged += n
  if (VERBOSE) console.log(`  ${n}× ${kind}/${value}: "${matchedSource}" → "${entry.to}"`)
}

// -------------------------------------------------------- custom field defs (JSONB)
async function patchCustomFieldJson(field, translations) {
  console.log(`\ncustom_field_defs.config_json->>'${field}'`)
  for (const [from, to] of Object.entries(translations)) {
    const pending = await client.query(
      `select count(*)::int as n from custom_field_defs
        where deleted_at is null and config_json->>'${field}' = $1`,
      [from],
    )
    const already = await client.query(
      `select count(*)::int as n from custom_field_defs
        where deleted_at is null and config_json->>'${field}' = $1`,
      [to],
    )
    totalAlready += already.rows[0].n

    if (pending.rows[0].n === 0) {
      if (already.rows[0].n === 0) skipped.push(`${field}: "${from}" (no matching row)`)
      continue
    }

    if (!APPLY) {
      console.log(`  would update ${pending.rows[0].n}× "${from}" → "${to}"`)
      totalChanged += pending.rows[0].n
      continue
    }
    const n = await run(from,
      `update custom_field_defs
          set config_json = jsonb_set(config_json, '{${field}}', to_jsonb($2::text)),
              updated_at = now()
        where deleted_at is null and config_json->>'${field}' = $1`,
      [from, to])
    totalChanged += n
    if (VERBOSE) console.log(`  ${n}× "${from}" → "${to}"`)
  }
}

await patchCustomFieldJson('label', map.customFieldLabels)
await patchCustomFieldJson('description', map.customFieldDescriptions)

// ------------------------------------------------------------------------ summary
console.log(`\n${'='.repeat(60)}`)
console.log(APPLY ? `rows updated:        ${totalChanged}` : `rows that WOULD change: ${totalChanged}`)
console.log(`rows already Polish: ${totalAlready}`)
if (skipped.length) {
  console.log(`\nmappings that matched nothing (${skipped.length}) — the seed data may have`)
  console.log('changed upstream, or the row does not exist in this database:')
  for (const item of skipped) console.log(`  - ${item}`)
}
if (!APPLY) console.log('\nDry run. Re-run with --apply to write.')
console.log('')

await client.end()
