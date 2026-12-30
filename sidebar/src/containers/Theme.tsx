import primitives from '@primer/primitives'
import { BaseStyles, ThemeProvider, useTheme } from '@primer/react'
import theme from '@primer/react/lib-esm/theme'
import { PropsWithChildren } from 'common'
import React, { useLayoutEffect, useSyncExternalStore } from 'react'
import { insertMountPoint } from 'utils/DOMHelper'
import { createAppearanceStore } from '../../../src/shared/appearance'

// Temporary color fix for out-of-date embedded @primer/primitives in @primer/react
// The `*_tritanopia` themes are actually not bundled within @primer/react@35.2.2
// TODO: Upgrade @primer/react to support these themes
const fixedTheme = {
  ...theme,
  colorSchemes: {
    ...theme.colorSchemes,
    light_tritanopia: theme.colorSchemes.light,
    dark_tritanopia: theme.colorSchemes.dark,
  },
}

const validColorSchemes = Object.keys(fixedTheme.colorSchemes) as EnumString<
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
    return () => { delete target.dataset.treeglyphScheme }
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
      colorMode={mode === 'system' ? 'auto' : mode === 'dark' ? 'night' : 'day'}
      dayScheme={dayScheme}
      nightScheme={nightScheme}
      theme={fixedTheme}
    >
      <Palette>{children}</Palette>
    </ThemeProvider>
  )
}
