import type { ModuleInjectionTable } from '@open-mercato/shared/modules/widgets/injection'

export const injectionTable: ModuleInjectionTable = {
  'menu:topbar:profile-dropdown': [
    {
      widgetId: 'appearance.injection.profile-menu',
      priority: 95,
    },
  ],
}
