import type { ModuleInfo } from '@open-mercato/shared/modules/registry'

// Polish-translation override layer for core Open Mercato modules.
//
// Several core modules ship an i18n/pl.json whose values are still English
// (untranslated). The dictionary merge order is app-base then per-module
// (Object.assign), so a later module overrides an earlier one — and app-owned
// (`@app`) modules load AFTER the core packages. This module is registered last
// in src/modules.ts and carries ONLY core keys whose PL value was missing, so
// its Polish values win over the core defaults without ejecting anything.
//
// Regeneration: re-run the scan/translate pipeline after an OM upgrade (see
// scratchpad scripts / project notes) and refresh i18n/pl.json. Keys here are
// intentionally cross-module; do not add app-module keys (those live in their
// own module dictionaries).
export const metadata: ModuleInfo = {
  name: 'pl_overrides',
  title: 'Polskie tłumaczenia (nakładka na moduły core)',
  version: '0.1.0',
  description: 'Kompletne polskie tłumaczenia nadpisujące nieprzetłumaczone klucze i18n modułów core Open Mercato. Ładowany po modułach core, więc jego wartości wygrywają.',
  author: 'Open Mercato',
  license: 'MIT',
}

export default metadata
