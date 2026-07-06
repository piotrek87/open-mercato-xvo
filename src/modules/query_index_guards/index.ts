import type { ModuleInfo } from '@open-mercato/shared/modules/registry'

export const metadata: ModuleInfo = {
  name: 'query_index_guards',
  title: 'Query Index Guards',
  version: '0.1.0',
  description:
    'App-level, module-neutral hardening migrations for the core query_index tables (e.g. the search_tokens dedup UNIQUE index). Holds generic query_index guards that are not tied to any single domain module.',
  author: 'OpenMercato',
  license: 'MIT',
}
