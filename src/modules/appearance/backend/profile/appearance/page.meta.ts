import React from 'react'
import { Palette } from 'lucide-react'
import type { PageMetadata } from '@open-mercato/shared/modules/registry'

export const metadata: PageMetadata = {
  requireAuth: true,
  pageTitle: 'Wygląd',
  pageTitleKey: 'appearance.page.title',
  pageGroup: 'Profile',
  pageGroupKey: 'appearance.nav.group',
  pageOrder: 40,
  icon: React.createElement(Palette, { className: 'size-4' }),
  pageContext: 'profile' as const,
  breadcrumb: [{ label: 'Wygląd', labelKey: 'appearance.page.title' }],
}
