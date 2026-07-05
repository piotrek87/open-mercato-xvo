/**
 * Palette registry for the appearance module.
 *
 * A palette is a named set of overrides of the design-system tokens, shipped as a
 * `.palette-<id>` class in src/app/globals.css. Palettes are ORTHOGONAL to the
 * light/dark mode handled by @open-mercato/ui's ThemeProvider: mode picks the
 * `:root` vs `.dark` block, the palette class picks the color family within it.
 *
 * Selection persists in localStorage under `om-palette` and is applied
 * pre-hydration by public/theme-init.js (no flash of the default palette).
 *
 * Curated from battle-tested community palettes with published readability
 * rationale (Rosé Pine, Catppuccin, Nord, Everforest) plus one custom
 * high-contrast set — see the design notes in globals.css.
 */

export const PALETTE_STORAGE_KEY = 'om-palette'

export type PaletteId = 'default' | 'rose' | 'obsidian' | 'arcana' | 'nord' | 'grove'

export type PaletteDefinition = {
  id: PaletteId
  nameKey: string
  nameFallback: string
  descriptionKey: string
  descriptionFallback: string
  /** Swatch preview: [background, surface, primary, accent] per mode. */
  preview: { light: [string, string, string, string]; dark: [string, string, string, string] }
}

export const PALETTES: PaletteDefinition[] = [
  {
    id: 'default',
    nameKey: 'appearance.palette.default.name',
    nameFallback: 'Mercato',
    descriptionKey: 'appearance.palette.default.desc',
    descriptionFallback: 'Domyślny, neutralny wygląd Open Mercato.',
    preview: {
      light: ['#ffffff', '#f7f7f8', '#252525', '#6366f1'],
      dark: ['#252525', '#343434', '#ebebeb', '#818cf8'],
    },
  },
  {
    id: 'rose',
    nameKey: 'appearance.palette.rose.name',
    nameFallback: 'Rosé',
    descriptionKey: 'appearance.palette.rose.desc',
    descriptionFallback: 'Ciepły, przytulny róż — dla miłośników pastelowych klimatów (Rosé Pine).',
    preview: {
      light: ['#faf4ed', '#fffaf3', '#b4637a', '#907aa9'],
      dark: ['#191724', '#1f1d2e', '#ebbcba', '#c4a7e7'],
    },
  },
  {
    id: 'obsidian',
    nameKey: 'appearance.palette.obsidian.name',
    nameFallback: 'Obsydian',
    descriptionKey: 'appearance.palette.obsidian.desc',
    descriptionFallback: 'Grafit i krew — twardy, wysokokontrastowy klimat dla fanów ciężkich brzmień.',
    preview: {
      light: ['#fafafa', '#ffffff', '#b91c1c', '#dc2626'],
      dark: ['#121212', '#1c1c1e', '#dc2626', '#ef4444'],
    },
  },
  {
    id: 'arcana',
    nameKey: 'appearance.palette.arcana.name',
    nameFallback: 'Arkana',
    descriptionKey: 'appearance.palette.arcana.desc',
    descriptionFallback: 'Mistyczny fiolet rodem z fantastyki — pastelowa magia (Catppuccin).',
    preview: {
      light: ['#eff1f5', '#ffffff', '#8839ef', '#7287fd'],
      dark: ['#1e1e2e', '#252536', '#cba6f7', '#b4befe'],
    },
  },
  {
    id: 'nord',
    nameKey: 'appearance.palette.nord.name',
    nameFallback: 'Nord',
    descriptionKey: 'appearance.palette.nord.desc',
    descriptionFallback: 'Chłodny, wyciszony błękit sprzyjający skupieniu i długiej pracy (Nord).',
    preview: {
      light: ['#eceff4', '#ffffff', '#5e81ac', '#81a1c1'],
      dark: ['#2e3440', '#3b4252', '#88c0d0', '#81a1c1'],
    },
  },
  {
    id: 'grove',
    nameKey: 'appearance.palette.grove.name',
    nameFallback: 'Zagajnik',
    descriptionKey: 'appearance.palette.grove.desc',
    descriptionFallback: 'Ciepła zieleń i pergamin — przyjemnie jak w leśnej chatce (Everforest).',
    preview: {
      light: ['#f6eedd', '#fdf6e3', '#2b6e57', '#3a8f6e'],
      dark: ['#2d353b', '#343f44', '#a7c080', '#83c092'],
    },
  },
]

const PALETTE_IDS = new Set<PaletteId>(PALETTES.map((p) => p.id))

export function isPaletteId(value: unknown): value is PaletteId {
  return typeof value === 'string' && PALETTE_IDS.has(value as PaletteId)
}

export function readStoredPalette(): PaletteId {
  if (typeof window === 'undefined') return 'default'
  try {
    const stored = localStorage.getItem(PALETTE_STORAGE_KEY)
    if (isPaletteId(stored)) return stored
  } catch {
    // localStorage unavailable (private mode / iframe) — default palette, same
    // graceful degradation as the mode handling in @open-mercato/ui ThemeProvider.
  }
  return 'default'
}

export function applyPalette(id: PaletteId): void {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  for (const cls of Array.from(root.classList)) {
    if (cls.startsWith('palette-')) root.classList.remove(cls)
  }
  if (id !== 'default') root.classList.add(`palette-${id}`)
  try {
    localStorage.setItem(PALETTE_STORAGE_KEY, id)
  } catch {
    // Non-persistent but still applied for this session.
  }
}
