# Keeping the Polish UI complete (including after framework upgrades)

## The problem this document exists for

Open Mercato ships a Polish locale for every module, with **zero missing keys** — but
a large share of the values are still the English source string. Measured on 0.6.6
across all 41 shipped dictionaries (13 996 keys):

| Locale | Values identical to English | Missing keys |
|---|---|---|
| `pl` | 1 597 (11.4%) | 0 |
| `de` | 2 700 (19.3%) | 0 |
| `es` | 2 512 (17.9%) | 0 |

Polish is in fact the best-covered non-English locale. The reason the UI still *felt*
half-translated is that the gap is not spread evenly — it clusters in the modules this
app lives in:

| Module | Untranslated | Share |
|---|---|---|
| `webhooks` | 127 / 159 | 80% |
| `data_sync` | 72 / 123 | 59% |
| `customer_accounts` | 159 / 334 | 48% |
| `integrations` | 94 / 203 | 46% |
| `customers` | 544 / 2782 | 20% |
| `staff` | 191 / 1160 | 16% |
| `workflows` | 166 / 1199 | 14% |

Fully translated (0 stubs): `dashboards`, `notifications`, `translations`, `progress`,
`shipping_carriers`. The pattern is age: mature modules are done, newer ones are stubs.

**Why it silently regrows.** The source of truth is `en.json`. When a feature adds keys,
the English value gets copied into `pl/de/es` so the key exists (otherwise the UI would
render a raw key). After that nothing complains: the key is present, no "missing
translation" warning fires, tests pass, and the screen shows plausible English. The debt
is invisible to tooling and visible only to a user reading the screen — so **every
upgrade can add new English placeholders without anyone noticing**.

## The two mechanisms this app uses

### 1. `src/modules/pl_overrides` — the override layer

The dictionary merge is **module > app**: `loadDictionary` spreads the app dictionary
first, then `Object.assign`s each module's dictionary in module order. So
`src/i18n/pl.json` **cannot** override a value a core module already provides. The only
way to fix a package value without ejecting is a module dictionary loaded *after* core —
app modules (`from: '@app'`) load after packages, and `pl_overrides` is registered
**last** in `src/modules.ts`.

It carries only keys whose package value was still English. Nothing else belongs there:
app-module strings live in their own module dictionaries.

### 2. `yarn i18n:untranslated` — the regrowth alarm

`scripts/i18n-untranslated.mjs` reports every key whose target-locale value equals the
English one, split into:

- **APP dictionary** (`src/i18n/pl.json`) — ours to fix directly.
- **PACKAGE dictionaries** — not ours to edit; counted as *covered* when `pl_overrides`
  (or any app module dictionary) supplies a different value, *uncovered* otherwise.

Uncovered keys are exactly the strings that leak English to users. Exit code is 1 when
anything is uncovered, so it can gate CI.

```bash
yarn i18n:untranslated              # summary + first 15 offenders
yarn i18n:untranslated:table        # per-module coverage table
node scripts/i18n-untranslated.mjs --list            # every key
node scripts/i18n-untranslated.mjs --locale de       # other locales
node scripts/i18n-untranslated.mjs --json            # machine-readable
```

Words genuinely identical in Polish (`Status`, `SKU`, `Markdown`, brand names, language
endonyms) live in `scripts/i18n-untranslated-allowlist.json` so they stop being noise.
Placeholder-only values (`{status}`) are skipped automatically. **Never allowlist a key
just to silence the report** — that is how the debt became invisible in the first place.

## Post-upgrade checklist (the answer to "will it still be translated?")

Run this every time `@open-mercato/*` is bumped. Nothing here is automatic.

1. `yarn install && yarn generate`
2. `yarn i18n:untranslated`
3. If it reports uncovered package keys, they are **new** English placeholders shipped by
   the upgrade. Translate them into `src/modules/pl_overrides/i18n/pl.json`
   (`--json` output makes it scriptable), then re-run until clean.
4. If it reports app-dictionary keys, the upgrade added new `ui.*` / shared keys that the
   app template seeds in English — translate them in `src/i18n/pl.json`.
5. Re-run `yarn i18n:untranslated` — it must exit 0 before the upgrade is considered done.

Expected size: the 0.6.5 → 0.6.6 bump added no new stubs, but a feature-heavy release
can add dozens. Catching them at upgrade time costs minutes; catching them from a
customer demo costs credibility.

## Why `ui.*` keys are the app's problem, not the framework's

`@open-mercato/ui` and `@open-mercato/shared` ship **no dictionaries at all** — their
components call `t('ui.something', 'English fallback')`. The translations must come from
the *app* dictionary, and `create-mercato-app` seeds `src/i18n/{pl,de,es}.json` with the
English values. Every new Open Mercato app therefore starts with a few hundred English
`ui.*` strings, and no tooling flags it. That is filed upstream (see
`.ai/upstream/`), but until it is fixed, step 4 above is permanent work for every app.

## Do not use `OM_FORCE_LOCALE` to "make it Polish"

`OM_FORCE_LOCALE=pl` pins the locale by short-circuiting `detectLocale()` **before** the
`locale` cookie is read. The language switcher then writes a cookie the server ignores —
a visibly present, permanently dead control (the backend `ProfileDropdown` does not honour
`localeLocked`, unlike the frontend `LanguageSwitcher`). This app wants Polish *by default*
with a working switcher, so the default lives in `src/proxy.ts`: seed `locale=pl` only when
the visitor has no cookie; any explicit choice wins from then on.

Related: `public/locale-init.js` defaults locale-less `toLocaleDateString()` /
`Intl.DateTimeFormat` calls to `<html lang>` (which the root layout sets from
`detectLocale()`), because ~30 core `customers` components omit the locale argument and
would otherwise format dates against the browser locale. It follows the switcher rather
than hardcoding `pl-PL`.
