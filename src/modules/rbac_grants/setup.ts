import type { ModuleSetupConfig } from '@open-mercato/shared/modules/setup'

export const setup: ModuleSetupConfig = {
  defaultRoleFeatures: {
    employee: [
      // Portal-account read access. The customer_accounts injection widgets
      // ("account-status" on a person, "company-users" on a company) are part of
      // the CRM detail pages every employee uses, and they GET
      // /api/customer_accounts/admin/users, which hard-checks
      // `customer_accounts.view` (403 otherwise). Core grants customer_accounts.*
      // to superadmin/admin only, so an employee opening a person/company saw an
      // "Access denied" toast — and, because QueryProvider calls
      // notifyForbiddenAccess() without arguments, the toast fell back to the
      // misleading "requires the role 'admin'" wording. Read-only feature: it
      // lists portal users, it does not allow managing them.
      'customer_accounts.view',
    ],
  },
}

export default setup
