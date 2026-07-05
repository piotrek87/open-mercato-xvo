import { InjectionPosition } from '@open-mercato/shared/modules/widgets/injection-position'
import type { InjectionMenuItemWidget } from '@open-mercato/shared/modules/widgets/injection'

/**
 * "Wygląd" entry in the topbar profile dropdown, placed directly AFTER the
 * built-in dark-mode toggle (built-in item id 'theme-toggle' in
 * @open-mercato/ui ProfileDropdown) — the palette picker lives right under the
 * setting users already associate with theming.
 */
const widget: InjectionMenuItemWidget = {
  metadata: {
    id: 'appearance.injection.profile-menu',
    title: 'Appearance profile menu item',
  },
  menuItems: [
    {
      id: 'appearance-profile-link',
      labelKey: 'appearance.nav.label',
      label: 'Wygląd',
      icon: 'Palette',
      href: '/backend/profile/appearance',
      placement: { position: InjectionPosition.After, relativeTo: 'theme-toggle' },
    },
  ],
}

export default widget
