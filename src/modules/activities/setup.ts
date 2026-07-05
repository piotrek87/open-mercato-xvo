import type { ModuleSetupConfig } from '@open-mercato/shared/modules/setup'

export const setup: ModuleSetupConfig = {
  defaultRoleFeatures: {
    superadmin: ['activities.*'],
    admin: [
      'activities.view',
      'activities.manage',
      'activities.complete',
      'activities.cancel',
      'activities.view_private',
      'activities.manage_types',
    ],
    employee: [
      'activities.view',
      'activities.manage',
      'activities.complete',
      'activities.cancel',
      // Person/company detail resolves activity AUTHOR display names via
      // GET /api/auth/users (core ActivitiesSection) — without this grant every
      // employee visiting a contact with activities got an "Access denied:
      // auth.users.list" toast. Read-only staff-name lookup, no user management.
      'auth.users.list',
    ],
    viewer: ['activities.view', 'auth.users.list'],
  },
}

export default setup
