import type { ModuleInfo } from '@open-mercato/shared/modules/registry'

// App-level RBAC grant layer.
//
// Core modules ship their own `defaultRoleFeatures`, and those defaults are
// sometimes narrower than this deployment needs. Rather than ejecting a core
// module (or hand-editing role ACLs in the DB, which the next
// `auth sync-role-acls` would not re-apply), this module declares the extra
// grants declaratively in its own `setup.ts`. The setup collector merges
// `defaultRoleFeatures` from every enabled module, so our entries are additive:
// nothing is taken away from the core defaults.
//
// Add a short comment for every grant explaining which UI/API it unblocks, so
// the list stays auditable. Feature ids must exist in the owning module's
// `acl.ts` — a typo silently grants nothing.
export const metadata: ModuleInfo = {
  name: 'rbac_grants',
  title: 'Nadania uprawnień (warstwa aplikacji)',
  version: '0.1.0',
  description: 'Deklaratywne nadania uprawnień dla domyślnych ról, uzupełniające węższe wartości domyślne modułów core.',
  author: 'Open Mercato',
  license: 'MIT',
}

export default metadata
