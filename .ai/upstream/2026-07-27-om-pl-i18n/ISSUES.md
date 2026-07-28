# Upstream issues for Open Mercato — found while making a Polish deployment complete

Found on `@open-mercato/* 0.6.6` while pinning a standalone app to Polish for a customer
demo. Ordered by impact. Every file reference points at the published package sources
(`node_modules/@open-mercato/<pkg>/src/...`), which map to `packages/<pkg>/src/...` in the
monorepo. Each item is written to be pasted as a GitHub issue as-is.

Items 1–10 come from that work. Items 11–15 are **not** i18n bugs — we ran into them while
verifying the translated UI and then deploying it to a client environment, and they are the
more severe half of this list: two fail-open filters, an unbounded index table, a re-index
command that can leave an entity with no index, and two container-template defaults that make
a first deployment fail or crawl. Each is backed by measurements from a real installation.

Companion PR: the translations themselves (see `REPORT.md` in this directory) — 1319
values across 19 dictionaries.

## How to file this

Repository: <https://github.com/open-mercato/open-mercato> — public, MIT, Issues enabled.
`CONTRIBUTING.md` rules that apply here:

- **Pull requests target `develop`** (`main` is release-ready; hotfixes only). Topic branches
  named `feat/<name>`, `fix/<name>` or `chore/<name>`.
- CI must be green, and the PR description should state the testing performed (lint, unit,
  integration, CLI).
- A CLA exists at `apps/docs/cla.md` — check it before the first PR.
- Never touch `packages/enterprise/` — PRs modifying it cannot be accepted.
- Significant changes want a spec under `.ai/specs/{YYYY-MM-DD}-{title}.md`.

Suggested split — do **not** file one giant issue:

| # | What | Type |
|---|---|---|
| 1 | CI check for locale values equal to English | issue + optional PR (script attached below) |
| 2 | `packages/ui` / `shared` ship no dictionaries | issue |
| 3 | `ProfileDropdown` ignores `localeLocked` | issue + one-line PR |
| 4 | 35 locale-less date calls in `customers` | issue |
| 5 | Forbidden-access toast blames a role | issue |
| 6 | Widget metadata literals instead of i18n keys | issue |
| 7 | `PhoneNumberField` defaults to US | issue |
| 8 | Hardcoded `NEW` badge | issue + one-line PR |
| 9 | Two-form pluralization breaks Slavic locales | issue |
| 10 | Option labels: read accepts `{value,label}`, write rejects it | issue |
| 11 | **Deals list stops filtering associations without an active org** | issue — file first, highest severity |
| — | 1319 Polish translations | PR (`files/` in this directory) |

With the `gh` CLI available (`winget install GitHub.cli && gh auth login`), each issue is:

```bash
gh issue create --repo open-mercato/open-mercato \
  --title "<title line from the section below>" \
  --body-file <(sed -n '/^## 11\./,/^---$/p' ISSUES.md)
```

Without `gh`, paste each section into the web form; the section bodies are already written as
standalone issue text. For the translations PR, fork the repo, copy `files/**` over
`packages/**` (see `REPORT.md` for the exact loop), branch as
`chore/pl-translations`, and target `develop`.

---

## 1. No guard against locale values that are still the English source string

**Title:** i18n: add a CI check for locale values identical to `en.json` (1574 in `pl`, 2700 in `de`)

Every module ships `pl/de/es` dictionaries with **zero missing keys**, but a large share of
the *values* are still the English source. Measured across all 41 shipped dictionaries in
0.6.6 (13 996 keys):

| Locale | Values identical to English | Missing keys |
|---|---|---|
| `pl` | 1 574 (11.2%) | 0 |
| `de` | 2 700 (19.3%) | 0 |
| `es` | 2 512 (17.9%) | 0 |

The gap is not spread evenly — it clusters by module age: `webhooks` 127/159 (80%),
`data_sync` 72/123, `customer_accounts` 159/334, `integrations` 94/203, `customers`
544/2782, `staff` 191/1160, `workflows` 166/1199, while `dashboards`, `notifications`,
`translations`, `progress` and `shipping_carriers` are at zero. So a user of a
CRM-centric deployment meets the untranslated cluster immediately and concludes the
locale "does not work", even though 88.8% of `pl` is done.

**Why it stays invisible.** When a feature adds keys, the English value is copied into the
other locales so the key exists (otherwise the UI renders a raw key). After that nothing
complains: the key is present, no missing-translation warning fires, tests pass, and the
screen shows plausible English. The debt is undetectable by tooling and detectable only by
a native speaker reading the UI — so it grows with every release.

**Proposed fix:** a check that fails when `<locale>.json[key] === en.json[key]` for values
that contain translatable words, with an explicit per-package allowlist for deliberate
invariants (`Status`, `SKU`, brand names, technical codes, example placeholders) and
automatic skipping of placeholder-only values (`{status}`). A working implementation is
attached below — it is what we run in our app (`yarn i18n:untranslated`), and it reports
0 uncovered after our override layer is applied, so the signal-to-noise ratio is usable.

Suggested location: `scripts/i18n-check-untranslated.mjs`, wired into the same CI job as
`i18n:check-hardcoded` / `i18n:check-values`.

---

## 2. `@open-mercato/ui` and `@open-mercato/shared` ship no dictionaries, so every app re-translates `ui.*`

**Title:** i18n: `ui.*` keys have no package dictionary — every app must translate the shared UI itself

`packages/ui` and `packages/shared` contain no `i18n/` directory. Their components call
`t('ui.something', 'English fallback')`, so the only place those keys can be translated is
the **app** dictionary — and `create-mercato-app` seeds `src/i18n/{pl,de,es}.json` with the
English values.

Consequence: every new Open Mercato app starts with a few hundred English strings in
shared UI that no per-app work can avoid and no tooling flags. In our app it was 253 keys,
covering things a user meets on the first screen: `ui.collapsible.fieldPlural` renders
"· 5 fields" next to every form section, plus the entire advanced-filter operator list
(`contains`, `is empty`, `greater than`, …), the column chooser, saved views, the wizard,
and DataTable bulk actions.

**Proposed fix (either):**
- ship `packages/ui/src/i18n/<locale>.json` so shared-UI translations are maintained once
  upstream and apps only override intentionally; or
- translate the values in the `create-mercato-app` template dictionaries, so new apps at
  least start correct.

The first is strongly preferable: the template approach means every existing app keeps its
own divergent copy of the same 253 strings.

---

## 3. Backend `ProfileDropdown` ignores `localeLocked`, so `OM_FORCE_LOCALE` leaves a dead language switcher

**Title:** `OM_FORCE_LOCALE` hides the frontend LanguageSwitcher but not the backend profile-menu language submenu

`OM_FORCE_LOCALE` is documented as pinning the locale *and* hiding switchers, and
`I18nProvider` exposes exactly that via `localeLocked` / `useLocaleLocked()`:

- `packages/ui/src/frontend/LanguageSwitcher.tsx:16,50` — reads `useLocaleLocked()` and
  `return null` when locked. Correct.
- `packages/ui/src/backend/ProfileDropdown.tsx:6` — imports only `useT, useLocale`; the
  language submenu at lines 284–330 renders unconditionally over the hardcoded
  `locales` list.

So with `OM_FORCE_LOCALE=pl` the backend profile menu still shows **Language ▸ English /
Polski / Español / Deutsch**, and picking one is a no-op: `handleLocaleChange`
(`ProfileDropdown.tsx:122`) POSTs `/api/auth/locale`, the cookie is written, the page
reloads — and `detectLocale()` (`packages/shared/src/lib/i18n/server.ts:31`) returns the
forced locale before the cookie is ever read. A visibly present, permanently dead control:
the user concludes language switching is broken.

**Fix:** one line — call `useLocaleLocked()` in `ProfileDropdown` and skip the `language`
entry when locked (it is already in the `builtInMenuItems` list at line 156, so it can be
filtered there).

**Verified live** on 0.6.6 as a backend admin user.

---

## 4. 35 date calls in `customers` format against the browser locale, not the app locale

**Title:** `customers` detail components call `toLocaleDateString(undefined, …)` — dates ignore the app locale

35 occurrences across 22 files in `packages/core/src/modules/customers` pass `undefined`
as the locale to `toLocaleDateString` / `toLocaleTimeString` / `toLocaleString` /
`new Intl.DateTimeFormat`, which falls back to the **browser's** locale. Highest-visibility
examples: `components/detail/MiniWeekCalendar.tsx` (3), `PlannedActivitiesSection.tsx` (3),
`components/calendar/MonthGrid.tsx` (3), `AgendaList.tsx` (2), `ActivityTimeline.tsx` (2),
`ActivityCard.tsx` (2), `ActivitiesCard.tsx` (2), plus `ChangelogTab`, `DealDetailHeader`,
`CompanyCard`, `PipelineStepper`, `UpcomingMeetingsWidget` and the deals-pipeline popovers.

On an English-locale browser a fully Polish app renders "July 2026" and English weekday
names in the activity week strip on every person and company page. Neither the dictionary
layer nor `NEXT_PUBLIC_OM_DATE_FORMAT` can reach it (only DataTable reads that env), so an
app's only options are ejecting the module or monkey-patching `Intl` — we shipped the
latter as a stopgap.

Note the standalone `Calendar` component does this correctly via `useLocale()`, so the fix
is a mechanical, already-established pattern: thread `useLocale()` (or a shared
`useDateFormatter()` helper) into these call sites.

---

## 5. "Access denied" toast blames a role when the real cause is a missing feature

**Title:** `notifyForbiddenAccess()` without arguments claims the area "requires the role admin"

`packages/ui/src/backend/utils/api.ts`:
- `:83` `let DEFAULT_FORBIDDEN_ROLES: string[] = ['admin']`
- `:91` `formatForbiddenAccessMessage({ requiredRoles, requiredFeatures })`
- `:94` falls back to `DEFAULT_FORBIDDEN_ROLES` when no roles are passed
- `:99` `Access denied: this area requires the role "admin". Contact your administrator.`

`QueryProvider` calls `notifyForbiddenAccess()` with no arguments, so **any** 403 from any
query is reported as "requires the role admin". Two problems:

1. **It is usually wrong.** RBAC is feature-based (the docs even forbid `requireRoles`
   because role names mutate). Our actual cause was an `employee` role missing the
   `customer_accounts.view` feature, which the `customer_accounts` injection widgets
   (`account-status` on a person, `company-users` on a company) need because
   `api/admin/users.ts:32` hard-checks it. The toast sent us looking at roles for a while.
2. **It is untranslated.** The string is a hardcoded English literal, so it appears in
   English in every non-English deployment.

**Fix:** when no roles/features are supplied, use a cause-neutral message ("You do not have
access to this area") routed through `t()`, and let callers that *know* the requirement
pass it. Dropping the `['admin']` default would make the message honest.

---

## 6. `company-users` widget description is a hardcoded English literal

**Title:** `customer_accounts` company-users widget metadata description is not an i18n key

`packages/core/src/modules/customer_accounts/widgets/injection/company-users/widget.ts:8`
sets `description: 'Shows portal users associated with a CRM company'` — a raw literal.
Its sibling gets it right:
`widgets/injection/account-status/widget.ts:8` uses
`description: 'customer_accounts.widgets.accountStatus.description'`.

Because the description renders in the widget body on the company detail page, a Polish
deployment shows one Polish and one English description side by side in the same column.
Fix: add `customer_accounts.widgets.companyUsers.description` and reference the key.

---

## 7. `PhoneNumberField` always defaults to the United States

**Title:** phone input default country should follow locale/tenant, not `PHONE_COUNTRIES[0]`

`packages/ui/src/backend/inputs/PhoneNumberField.tsx:57` —
`const DEFAULT_COUNTRY = PHONE_COUNTRIES[0]`, and `:39` makes that `US / +1`. The component
accepts `defaultCountryIso2` (`:111`) but core forms do not pass it, so on a Polish
deployment every empty phone field on a person/company form starts as `us +1` and users
must change it on every record.

**Fix:** derive the default from the active locale (or the tenant/organization country)
with `PHONE_COUNTRIES[0]` as the last resort, or pass `defaultCountryIso2` from the
customers forms.

---

## 8. "NEW" badge is a hardcoded literal in the detail tabs

**Title:** detail-tab "NEW" badge is not translated

`packages/core/src/modules/customers/components/detail/PersonDetailTabs.tsx:71` renders the
literal `NEW`; `CompanyDetailTabs.tsx` does the same. It sits directly next to fully
translated tab labels ("Dziennik zmian NEW"), which reads like a rendering bug.
Fix: `t('customers.detail.tabs.newBadge', 'NEW')`.

---

## 9. Polish plurals need a third form in `ui.collapsible.*`

**Title:** i18n: two-form pluralization is insufficient for Slavic locales

`packages/ui/src/backend/crud/CollapsibleGroup.tsx:47-53` picks between
`ui.collapsible.fieldSingular` and `fieldPlural` on `count === 1`. Polish needs three
forms: 1 → "pole", 2–4 → "pola", 5+ → "pól". With two forms, "2 pól" is grammatically
wrong no matter which value we supply. Same for `ui.collapsible.error*` and
`ui.zone.validationErrors`.

Low severity (it renders next to a number, so meaning survives), but it caps how correct a
Polish UI can be, and it will affect `cs`, `ru`, `uk` identically if those locales are
added. A shared `plural(count, { one, few, many })` helper backed by `Intl.PluralRules`
would fix the whole class.

---

## 10. Custom-field option labels: the read path supports them, the write path rejects them

**Title:** custom-field `options` accept `{value, label}` when rendering but only `string | number` when saving

Two halves of the same contract disagree:

- **Render:** `packages/shared/src/modules/entities/options.ts:15-26` —
  `normalizeCustomFieldOption` accepts either a string or `{ value, label }`. For a bare
  string it sets `label = value`, so the raw stored slug is what the user sees.
- **Save:** `packages/core/src/modules/entities/api/definitions.ts:652` —
  `const customFieldOptionValueSchema = z.union([z.string(), z.number()])`, used by
  `options: z.array(customFieldOptionValueSchema).optional()`. The object form fails
  validation.

This is not hypothetical: the framework's own seed data ships the object form —
`example:todo / severity` is stored as
`[{"label":"Low","value":"low"},{"label":"Medium","value":"medium"},{"label":"High","value":"high"}]`.
So opening that field in the admin "Manage fields" editor and saving should already 400
today, on a clean install, with no user modification involved.

**Consequences for non-English deployments.** Because bare strings render as themselves,
every seeded select shows English-derived slugs in the dropdown regardless of locale — in
our database that is 98 option values such as `at_risk`, `economic_buyer`,
`full_grain_leather`, `part_time`. The object form would fix it without touching stored
values (labels are display-only, `value` is what records reference), but adopting it means
writing data the API refuses to accept back, so an app cannot safely use it. We therefore
left the slugs in place and are filing this instead.

**Fix:** widen the write schema to the same shape the reader already normalizes:

```ts
const customFieldOptionValueSchema = z.union([
  z.string(),
  z.number(),
  z.object({ value: z.union([z.string(), z.number()]), label: z.string().optional() }),
])
```

and make the field-definitions editor round-trip labels instead of flattening options to
strings. Worth a test that saves a definition containing object options — the current gap
would have been caught by one.

---

## 11. Deals list silently stops filtering associations in "All organizations" mode

**Title:** `/api/customers/deals` ignores `personId` / `companyId` when the session has no active organization

Not an i18n issue — found while verifying the Polish UI, and the most severe item here.

`packages/core/src/modules/customers/api/deals/route.ts`:

```ts
const organizationId = ctx.auth?.orgId                                   // :404
if (typeof tenantId === 'string' && typeof organizationId === 'string') { // :405
  const matchedIds = await fetchDealIdsMatchingAssociations(em, organizationId, tenantId, selectedPersonIds, selectedCompanyIds)
  intersectIds(matchedIds)
}
```

`fetchDealIdsMatchingAssociations` (`:129`) hardcodes `organization_id = ?`, so the guard
exists to satisfy it. But in **"All organizations"** mode `auth.orgId` is `null` — a mode the
org switcher offers to every principal with unrestricted organization visibility, not only
superadmins. The guard then fails and the association filter is **skipped entirely**, so the
endpoint returns every deal in the tenant. Fail-open: the absence of an org scope removes a
filter instead of tightening it.

**Reproduction (clean install, seeded demo data):**
1. Switch the org selector to "All organizations".
2. Open any person who has no linked deals — e.g. a contact at a company with zero deals.
3. Their "Deals" tab lists deals belonging to entirely different companies.

Verified against the database: 6 deals linked to 3 companies (2 each); the person under test
had 0 rows in `customer_deal_people` and their company 0 rows in `customer_deal_companies`,
yet the tab rendered 3 deals from other accounts. The client is not at fault — 
`components/detail/DealsSection.tsx:400` sets `personEntityId` correctly.

**Impact.** A CRM user sees another account's commercial data (title, value, stage, close
date, custom fields) on an unrelated contact record, and the counts on the tab are wrong.
Tenant isolation still holds — this is cross-organization/cross-record within a tenant — but
it silently misrepresents relationships, which is the core promise of a CRM.

The same `ctx.auth?.orgId`-only pattern appears three times in this file (`:366`, `:376`,
`:404`), so the tag and attention filters are affected the same way. Sibling routes already
use the better accessor: `people/route.ts:231`, `companies/route.ts:226` and
`comments/route.ts:146` all read `ctx.selectedOrganizationId ?? ctx.auth?.orgId ?? null`.

**Fix:** prefer `ctx.selectedOrganizationId ?? ctx.auth?.orgId`, and when no organization can
be resolved, still filter — scope `fetchDealIdsMatchingAssociations` by `tenant_id` alone
(making the `organization_id` predicate conditional) instead of skipping the filter. An
association filter that cannot be applied should return no rows, never all rows. Worth a
regression test that requests `?personId=` with `orgId=null` and asserts the result is
narrowed.

---

## 12. `search_tokens` has no uniqueness guard, so a re-index race multiplies every token

**Title:** `search_tokens` grows without bound — concurrent re-index paths each commit a full duplicate token set

Found on two independent installations. Severity is operational rather than functional: the
data stays correct, the table does not.

Measured state before intervention:

| | local dev | client environment |
|---|---|---|
| `search_tokens` rows | ~58 M | **32 898 009** |
| table size | 13 GB | **13 GB** |
| whole database | 24 GB | 13.1 GB |
| rows that justify it | — | 800 messages + ~2 600 other records |

On the client environment that is **~12 350 distinct tokens per message stored three times
over**. After deduplicating, the entire database went from 13.1 GB to **118 MB**.

**Mechanism.** A single write fans out into several near-simultaneous re-index paths: the
`query_index.upsert_one` subscriber calls `reindexSearchTokensForRecord` *and* emits
`search.index_record`, which re-runs the token strategy. Each path does DELETE-before-INSERT
in its own transaction, but `search_tokens` carries no unique constraint. At first-index
there are no rows to lock, so under READ COMMITTED every concurrent DELETE sees an empty set
and every INSERT commits its full token set. We consistently observed exactly ~3 identical
copies of each `(entity_type, entity_id, field, token_hash)` within a 1–2 s window. Nothing
ever prunes them, so the table only grows.

**Suggested fix** — a partial-safe UNIQUE index makes the database reject the duplicate, and
the losing racer's INSERT fails with `unique_violation`, which every write path already
tolerates (the deferred rebuild is fire-and-forget via `recordIndexerError`; the strategy
runs off the event bus). Outcome: one clean copy, no user-visible change.

```sql
CREATE UNIQUE INDEX IF NOT EXISTS search_tokens_dedup_uidx
  ON search_tokens (
    entity_type, entity_id, field, token_hash,
    COALESCE(organization_id, '00000000-0000-0000-0000-000000000000'::uuid),
    COALESCE(tenant_id,       '00000000-0000-0000-0000-000000000000'::uuid)
  );
```

`COALESCE` matters: a bare multi-column UNIQUE treats NULLs as distinct on PG < 15, which
would let scope-less duplicates through. Shipping this as a migration needs care on existing
installations — ours had to be deduplicated first (we truncated and re-indexed) because
building a UNIQUE index over a table that already holds duplicates fails.

Worth fixing at the source too: two independent code paths re-indexing the same record on one
write is wasted work even with the index in place.

---

## 13. `mergeIdFilter` cannot express "nothing matched", so interceptor-based narrowing is fail-open

**Title:** An empty `ids` list widens a CRUD list instead of emptying it

`packages/shared/src/lib/crud/ids.ts:56`:

```ts
export function mergeIdFilter(existingFilters, parsedIds) {
  if (parsedIds.length === 0) return existingFilters   // ← no narrowing applied
```

The documented extension point for narrowing a CRUD list is rewriting `query.ids` from a
`before` interceptor (`API Interceptors`: *"For filtering: rewrite `query.ids`"*). That
contract has no way to say **"the filter matched zero rows"**: writing `ids=''` is
indistinguishable from "no id filter", so the response comes back **unfiltered**.

Any interceptor that narrows by a computed set is therefore fail-open in exactly the case
where correctness matters most. We hit this while working around issue 11 and had to send a
syntactically valid but non-existent sentinel UUID to force an empty result — a workaround
every integrator will have to reinvent.

Two ways out, either is fine:

- let `before` return an explicit empty-result signal (e.g. `{ ok: true, empty: true }`), or
- distinguish "absent" from "present but empty" — when `ids` is present and parses to zero
  valid entries, install `id: { $in: [] }`.

Note the second also fixes a subtler case: a caller passing `?ids=` with only malformed
UUIDs currently gets the full list rather than nothing.

Same reasoning as issue 11 — a filter that cannot be satisfied should return no rows, never
all rows.

---

## 14. `query_index reindex` dies on large payloads and takes the whole run with it

**Title:** Re-indexing `audit_logs:action_log` exhausts the heap at 484 rows; one failing entity aborts every remaining entity

Two separate problems, same command.

**a) Memory.** `yarn mercato query_index reindex` reproducibly died on `audit_logs:action_log`
with **484 rows**:

```
FATAL ERROR: Ineffective mark-compacts near heap limit Allocation failed
[...] 3057.4 (3064.8) -> 3056.8 (3069.8) MB
```

3 GB for 484 rows means the batch is materialised and tokenised in memory; that entity stores
full change payloads (undo snapshots), so a handful of rows is a lot of JSON. Every other
entity we re-indexed — including `activities:activity` at 1 763 rows and `messages:message` at
800 — completed fine, so the row count is not the driver; payload size is. Passing
`--partitions 1 --batch 10` is the workaround, but the default should not depend on operators
discovering it.

**b) Blast radius.** Without `--entity`, the command iterates every registered entity
(`packages/core/src/modules/query_index/cli.ts:725-731`) and a failure aborts the run, so the
~185 entities queued behind the failing one never get processed. Worse, each entity starts
with `Purging existing index rows for <entity>` — so the entity that dies is left with its
index **purged and not rebuilt**. Our first run stopped at entity 18 of 203 and left
`audit_logs:action_log` with an empty index; `indexer_status_logs` showed two
`Reindex started` entries and no `Reindex completed`, which is how we spotted it.

Suggestions: stream/chunk the source rows instead of holding a batch, isolate per-entity
failures (log and continue rather than abort), and either purge inside the same transaction
as the rebuild or purge only after the rebuild succeeds, so a crash cannot leave an entity
with no index at all.

---

## 15. Container template: the recursive `chown` dominates build time, and the build heap is too small

**Title:** `chown -R` costs ~37 min of a 58 min image build; `--max-old-space-size=4096` no longer fits the typecheck

Applies if the app Dockerfile is still the one generated by `create-mercato-app` — ours
matches it apart from these two lines.

**a) `chown -R`.** Measured on a client host (8 cores, 15 GB RAM), full image build 3488 s:

| step | time |
|---|---|
| `yarn generate` | 141 s |
| `next build` incl. typecheck | 536 s |
| **`RUN adduser && chown -R omuser:omuser /app`** | **2235 s** |
| exporting layers | 443 s |

The recursive chown takes **more than four times the actual build**. It rewrites ownership
across the whole ~5 GB tree (`node_modules` dominates) and on overlayfs every chown forces a
copy-up into the upper layer, so it also duplicates those bytes in the image. Creating the
user before the copies and passing `--chown` on each `COPY` sets ownership as part of the copy
at no cost. `node_modules` can stay root-owned — the runtime only reads it, and the install
leaves world-readable modes.

**b) Build heap.** `RUN NODE_ENV=production NODE_OPTIONS="--max-old-space-size=4096" yarn build`
fails on 0.6.6 once an app has a normal number of modules: Next reports
`✓ Compiled successfully`, then the separate TypeScript worker (it inherits `NODE_OPTIONS`)
aborts with `Ineffective mark-compacts near heap limit` and `SIGABRT`, failing the whole
image. With nine entries in `transpilePackages` the type graph simply exceeds 4 GB. Raising it
to 8192 fixed it (typecheck then took 536 s). Better still as an `ARG` so memory-tight hosts
can dial it down without editing the template.

Both are one-line changes in the template and each saves every downstream user a long,
confusing debugging session — the failure mode of (b) in particular looks like a broken build,
not an out-of-memory condition, because the compile step reports success first.

---

## Attachment for issue 1 — the checker we run

`scripts/i18n-untranslated.mjs` in the app that found this, ~200 lines, no dependencies.
Reports values identical to English split by ownership (app dictionary vs package
dictionaries, the latter counted as covered when an app override module supplies a
different value), skips placeholder-only values, honours an explicit invariant allowlist,
and exits 1 when anything is uncovered. Happy to open it as a PR against `scripts/` if the
approach is wanted.
