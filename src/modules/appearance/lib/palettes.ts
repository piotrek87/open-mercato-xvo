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

export type PaletteId =
  | 'default'
  | 'klarowny'
  | 'rose'
  | 'obsidian'
  | 'arcana'
  | 'nord'
  | 'grove'
  | 'dracula'
  | 'neon'
  | 'retro'
  | 'solaris'
  | 'glebina'
  | 'espresso'
  | 'miod'
  | 'terminal'
  | 'szmaragd'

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
    id: 'klarowny',
    nameKey: 'appearance.palette.klarowny.name',
    nameFallback: 'Barwy bez barier',
    descriptionKey: 'appearance.palette.klarowny.desc',
    descriptionFallback:
      'Dla osób nierozróżniających barw — naukowa paleta Okabe-Ito (niebieski–pomarańcz zamiast czerwony–zielony), statusy rozróżnialne nawet w skali szarości.',
    preview: {
      light: ['#ffffff', '#efefef', '#0072b2', '#e69f00'],
      dark: ['#101214', '#1b1e21', '#56b4e9', '#e69f00'],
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
  {
    id: 'dracula',
    nameKey: 'appearance.palette.dracula.name',
    nameFallback: 'Dracula',
    descriptionKey: 'appearance.palette.dracula.desc',
    descriptionFallback: 'Kultowy motyw nocnych marków — fiolet i róż na graficie.',
    preview: {
      light: ['#f8f8f2', '#ffffff', '#644ac9', '#a3144d'],
      dark: ['#282a36', '#313442', '#bd93f9', '#ff79c6'],
    },
  },
  {
    id: 'neon',
    nameKey: 'appearance.palette.neon.name',
    nameFallback: 'Neonowa Noc',
    descriptionKey: 'appearance.palette.neon.desc',
    descriptionFallback: 'Synthwave lat 80. — neonowy róż i cyjan, Miami po zmroku.',
    preview: {
      light: ['#fdf5fb', '#ffffff', '#b5179e', '#0891b2'],
      dark: ['#241b2f', '#2d2440', '#ff7edb', '#36f9f6'],
    },
  },
  {
    id: 'retro',
    nameKey: 'appearance.palette.retro.name',
    nameFallback: 'Retro',
    descriptionKey: 'appearance.palette.retro.desc',
    descriptionFallback: 'Gruvbox — ciepły vintage terminala, pomarańcz i oliwka.',
    preview: {
      light: ['#fbf1c7', '#fefae8', '#af3a03', '#427b58'],
      dark: ['#282828', '#32302f', '#fe8019', '#8ec07c'],
    },
  },
  {
    id: 'solaris',
    nameKey: 'appearance.palette.solaris.name',
    nameFallback: 'Solaris',
    descriptionKey: 'appearance.palette.solaris.desc',
    descriptionFallback: 'Solarized — paleta wyliczona w laboratorium barw (CIELAB), łagodna dla oczu.',
    preview: {
      light: ['#fdf6e3', '#fffdf6', '#17629c', '#6c71c4'],
      dark: ['#002b36', '#073642', '#2aa198', '#268bd2'],
    },
  },
  {
    id: 'glebina',
    nameKey: 'appearance.palette.glebina.name',
    nameFallback: 'Głębina',
    descriptionKey: 'appearance.palette.glebina.desc',
    descriptionFallback: 'Oceaniczne granaty i turkusy — spokój morskich głębin.',
    preview: {
      light: ['#eef6f9', '#ffffff', '#0e7490', '#0369a1'],
      dark: ['#0f111a', '#191c2a', '#82aaff', '#7fdbca'],
    },
  },
  {
    id: 'espresso',
    nameKey: 'appearance.palette.espresso.name',
    nameFallback: 'Espresso',
    descriptionKey: 'appearance.palette.espresso.desc',
    descriptionFallback: 'Kawiarniane brązy i karmel — jak dobra kawa.',
    preview: {
      light: ['#f6f0e7', '#fdf9f2', '#6f4e37', '#a16207'],
      dark: ['#211a14', '#2b231b', '#d4a373', '#ddb892'],
    },
  },
  {
    id: 'miod',
    nameKey: 'appearance.palette.miod.name',
    nameFallback: 'Miód',
    descriptionKey: 'appearance.palette.miod.desc',
    descriptionFallback: 'Słoneczny bursztyn i ciepłe złoto.',
    preview: {
      light: ['#fffbeb', '#ffffff', '#b45309', '#a16207'],
      dark: ['#1c1710', '#292115', '#fbbf24', '#f59e0b'],
    },
  },
  {
    id: 'terminal',
    nameKey: 'appearance.palette.terminal.name',
    nameFallback: 'Terminal',
    descriptionKey: 'appearance.palette.terminal.desc',
    descriptionFallback: 'Fosforyzująca zieleń na czerni — klimat retro-hakerski.',
    preview: {
      light: ['#f1f7f2', '#ffffff', '#15803d', '#0d9488'],
      dark: ['#0b120e', '#131c16', '#4ade80', '#2dd4bf'],
    },
  },
  {
    id: 'szmaragd',
    nameKey: 'appearance.palette.szmaragd.name',
    nameFallback: 'Szmaragd',
    descriptionKey: 'appearance.palette.szmaragd.desc',
    descriptionFallback: 'Szlachetna zieleń ze złotem — elegancko i z klasą.',
    preview: {
      light: ['#f8f7f3', '#ffffff', '#047857', '#a16207'],
      dark: ['#101c17', '#182720', '#34d399', '#e3b341'],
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
