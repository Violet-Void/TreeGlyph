import primitives from '@primer/primitives'
import { BaseStyles, ThemeProvider, useTheme } from '@primer/react'
import theme from '@primer/react/lib-esm/theme'
import { PropsWithChildren } from 'common'
import React, { useLayoutEffect, useSyncExternalStore } from 'react'
import { insertMountPoint } from 'utils/DOMHelper'
import { createAppearanceStore } from '../../../src/shared/appearance'
import { isLightPalette, LightPalette, lightPalettes } from '../../../src/shared/light-palettes'
import { voidPalette } from '../../../src/shared/void-palette'

// Primer React reads nested tokens while the older SCSS reads CSS variables.
// Derive both from the same overrides; retain all other standard light tokens.
function paletteEdition(p: LightPalette | typeof voidPalette, mode: 'light' | 'dark' = 'light') {
  const base = theme.colorSchemes[mode]
  const overrides = {
    canvas: { default: p.canvas, subtle: p.surface, inset: p.tint, overlay: p.canvas },
    fg: { default: p.ink, muted: p.muted, subtle: p.muted },
    border: { default: p.edge, muted: p.edge },
    accent: { fg: p.accent, emphasis: 'emphasis' in p ? p.emphasis : p.accent, subtle: p.tint },
    btn: {
      text: p.ink, bg: p.canvas, border: p.edge, hoverBg: p.tint, activeBg: p.tint, focusBg: p.tint, focusBorder: p.accent,
      ...('controlEdge' in p ? { border: p.controlEdge, hoverBorder: p.controlEdge, activeBorder: p.controlEdge } : {}),
    },
  }
  const colors = { ...base.colors }
  const variables: [string, string][] = []
  for (const group of Object.keys(overrides) as (keyof typeof overrides)[]) {
    Object.assign(colors, { [group]: { ...base.colors[group], ...overrides[group] } })
    for (const [name, value] of Object.entries(overrides[group])) {
      const css = name.replace(/[A-Z]/g, upper => '-' + upper.toLowerCase())
      variables.push(['--color-' + group + '-' + css, value])
    }
  }
  return { scheme: { ...base, colors }, variables }
}
const editions = {
  'light-snow': paletteEdition(lightPalettes['light-snow']),
  'light-paper': paletteEdition(lightPalettes['light-paper']),
  'dark-void': paletteEdition(voidPalette, 'dark'),
}

// Temporary color fix for out-of-date embedded @primer/primitives in @primer/react
// The `*_tritanopia` themes are actually not bundled within @primer/react@35.2.2
// TODO: Upgrade @primer/react to support these themes
const fixedTheme = {
  ...theme,
  colorSchemes: {
    ...theme.colorSchemes,
    'light-snow': editions['light-snow'].scheme,
    'light-paper': editions['light-paper'].scheme,
    'dark-void': editions['dark-void'].scheme,
    light_tritanopia: theme.colorSchemes.light,
    dark_tritanopia: theme.colorSchemes.dark,
  },
}

const isCustomPalette = (name: string): name is keyof typeof editions => isLightPalette(name) || name === 'dark-void'
const validColorSchemes = Object.keys(fixedTheme.colorSchemes).filter(name => !isCustomPalette(name)) as EnumString<
  keyof (typeof primitives)['colors']
>[]

export const appearanceStore = createAppearanceStore(() => browser.storage)

export function useAppearance() {
  return useSyncExternalStore(appearanceStore.subscribe, appearanceStore.snapshot)
}

// The reveal handle is a portal into a sibling of the sidebar's React mount.
// Paint their common extension-owned root, never the surrounding site's html.
function Palette({ children }: PropsWithChildren) {
  const { resolvedColorScheme = 'dark' } = useTheme()
  useLayoutEffect(() => {
    const target = insertMountPoint()
    target.dataset.treeglyphScheme = resolvedColorScheme
    const chroma = isCustomPalette(resolvedColorScheme) ? editions[resolvedColorScheme].variables : []
    for (const [key, value] of chroma) target.style.setProperty(key, value)
    return () => {
      delete target.dataset.treeglyphScheme
      for (const [key] of chroma) target.style.removeProperty(key)
    }
  }, [resolvedColorScheme])
  return <BaseStyles>{children}</BaseStyles>
}

function subscribePalette(notify: () => void) {
  const observer = new MutationObserver(notify)
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-light-theme', 'data-dark-theme'],
  })
  return () => observer.disconnect()
}

function getPalettePair() {
  const { lightTheme, darkTheme } = document.documentElement.dataset
  // Only accept palette names supported by this bundled Primer version.
  const day = validColorSchemes.find(name => name === lightTheme && name.startsWith('light')) || 'light'
  const night = validColorSchemes.find(name => name === darkTheme && name.startsWith('dark')) || 'dark'
  return day + ':' + night
}

export function Theme({ children }: PropsWithChildren) {
  const mode = useAppearance()
  // The chosen mode is ours, but a change to the matching accessibility
  // palette on GitHub (e.g. high contrast) still reaches Primer and our CSS.
  const [dayScheme, nightScheme] = useSyncExternalStore(subscribePalette, getPalettePair).split(':')
  return (
    <ThemeProvider
      colorMode={mode === 'system' ? 'auto' : mode === 'dark' || mode === 'dark-void' ? 'night' : 'day'}
      dayScheme={isLightPalette(mode) ? mode : dayScheme}
      nightScheme={mode === 'dark-void' ? mode : nightScheme}
      theme={fixedTheme}
    >
      <Palette>{children}</Palette>
    </ThemeProvider>
  )
}
