'use client'
import * as React from 'react'
import { Check, Moon, Sun, MonitorSmartphone } from 'lucide-react'
import { Button } from '@open-mercato/ui/primitives/button'
import { Page, PageBody, PageHeader } from '@open-mercato/ui/backend/Page'
import { SectionHeader } from '@open-mercato/ui/backend/SectionHeader'
import { SegmentedControl, SegmentedControlItem } from '@open-mercato/ui/primitives/segmented-control'
import { useTheme } from '@open-mercato/ui/theme'

// Mirrors @open-mercato/ui ThemeProvider's Theme union (not re-exported from the barrel).
type Theme = 'light' | 'dark' | 'system'
import { flash } from '@open-mercato/ui/backend/FlashMessages'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { cn } from '@open-mercato/shared/lib/utils'
import {
  PALETTES,
  applyPalette,
  readStoredPalette,
  type PaletteId,
} from '../../../lib/palettes'

export default function AppearancePage() {
  const t = useT()
  const { theme, resolvedTheme, setTheme } = useTheme()
  const [palette, setPalette] = React.useState<PaletteId>('default')
  const [mounted, setMounted] = React.useState(false)

  React.useEffect(() => {
    setPalette(readStoredPalette())
    setMounted(true)
  }, [])

  const handleSelect = React.useCallback(
    (id: PaletteId) => {
      applyPalette(id)
      setPalette(id)
      flash(t('appearance.palette.applied', 'Motyw zastosowany'), 'success')
    },
    [t],
  )

  const previewMode: 'light' | 'dark' = resolvedTheme === 'dark' ? 'dark' : 'light'

  return (
    <Page>
      <PageHeader
        title={t('appearance.page.title', 'Wygląd')}
        description={t(
          'appearance.page.description',
          'Dopasuj kolorystykę aplikacji do siebie. Wybór zapisuje się w tej przeglądarce.',
        )}
      />
      <PageBody className="space-y-8">
        <section className="space-y-3">
          <SectionHeader title={t('appearance.mode.label', 'Tryb')} />
          <SegmentedControl
            value={theme}
            onValueChange={(value) => setTheme(value as Theme)}
            aria-label={t('appearance.mode.label', 'Tryb')}
          >
            <SegmentedControlItem value="light">
              <Sun className="size-4 mr-1.5" />
              {t('appearance.mode.light', 'Jasny')}
            </SegmentedControlItem>
            <SegmentedControlItem value="dark">
              <Moon className="size-4 mr-1.5" />
              {t('appearance.mode.dark', 'Ciemny')}
            </SegmentedControlItem>
            <SegmentedControlItem value="system">
              <MonitorSmartphone className="size-4 mr-1.5" />
              {t('appearance.mode.system', 'Systemowy')}
            </SegmentedControlItem>
          </SegmentedControl>
        </section>

        <section className="space-y-3">
          <SectionHeader title={t('appearance.palette.label', 'Motyw kolorystyczny')} />
          <p className="text-sm text-muted-foreground">
            {t(
              'appearance.palette.description',
              'Każdy motyw działa w trybie jasnym i ciemnym. Statusy (błąd/sukces/ostrzeżenie) pozostają wspólne dla czytelności.',
            )}
          </p>
          <div
            role="radiogroup"
            aria-label={t('appearance.palette.label', 'Motyw kolorystyczny')}
            className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
          >
            {PALETTES.map((p) => {
              const selected = mounted && palette === p.id
              const swatches = p.preview[previewMode]
              return (
                <Button
                  key={p.id}
                  type="button"
                  variant="outline"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => handleSelect(p.id)}
                  className={cn(
                    'h-auto flex-col items-stretch gap-0 whitespace-normal rounded-lg bg-card p-4 text-left font-normal',
                    selected ? 'border-accent-indigo ring-1 ring-accent-indigo' : undefined,
                  )}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium">{t(p.nameKey, p.nameFallback)}</span>
                    {selected ? <Check className="size-4 text-accent-indigo" aria-hidden /> : null}
                  </span>
                  <span className="mt-3 flex gap-1.5" aria-hidden>
                    {swatches.map((color, i) => (
                      <span
                        key={i}
                        className="h-8 flex-1 rounded-md border border-border/60"
                        style={{ backgroundColor: color }}
                      />
                    ))}
                  </span>
                  <span className="mt-3 text-xs text-muted-foreground">{t(p.descriptionKey, p.descriptionFallback)}</span>
                </Button>
              )
            })}
          </div>
        </section>
      </PageBody>
    </Page>
  )
}
