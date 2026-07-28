import type { ModuleInfo } from '@open-mercato/shared/modules/registry'

export const metadata: ModuleInfo = {
  name: 'customers_guards',
  title: 'Customers Guards',
  version: '0.1.0',
  description:
    'App-level guards for the core customers module. Currently: re-applies the person/company association filter on GET /api/customers/deals, which the core route silently skips whenever the request has no concrete organization in scope (the "All organizations" switcher) — a fail-open that leaks other companies\' deals onto a person detail page.',
  author: 'OpenMercato',
  license: 'MIT',
}
