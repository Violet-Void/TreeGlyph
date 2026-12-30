import {
  createTheme,
  type ThemeOptions,
  ThemeProvider,
  useMediaQuery,
} from '@mui/material';
import { type ReactNode, useLayoutEffect, useSyncExternalStore } from 'react';
import Browser from 'webextension-polyfill';
import { createAppearanceStore } from '@/shared/appearance';
import { type LightPalette, lightPalettes } from '@/shared/light-palettes';
import { voidPalette } from '@/shared/void-palette';

// Only extension pages read their previous MUI preference. Never touch the
// host page's localStorage or change its CSS/OS color mode.
function initialPageMode() {
  try {
    const saved = localStorage.getItem('mui-mode');
    return saved === 'light' || saved === 'dark' || saved === 'system'
      ? saved
      : undefined;
  } catch {
    return undefined;
  }
}
export const appearanceStore = createAppearanceStore(
  () => Browser.storage,
  initialPageMode()
);
const rounded: ThemeOptions = {
  shape: { borderRadius: 10 },
  components: {
    // biome-ignore lint/style/useNamingConvention: MUI component theme slot.
    MuiPaper: { styleOverrides: { root: { backgroundImage: 'none' } } },
    // biome-ignore lint/style/useNamingConvention: MUI component theme slot.
    MuiButton: {
      styleOverrides: {
        root: { textTransform: 'none', borderRadius: 10, fontWeight: 600 },
      },
    },
    // biome-ignore lint/style/useNamingConvention: MUI component theme slot.
    MuiIconButton: { styleOverrides: { root: { borderRadius: 10 } } },
    // biome-ignore lint/style/useNamingConvention: MUI component theme slot.
    MuiOutlinedInput: { styleOverrides: { root: { borderRadius: 10 } } },
  },
};
function lightEdition(p: LightPalette) {
  return createTheme({
    ...rounded,
    palette: {
      mode: 'light',
      primary: { main: p.accent, contrastText: '#fff' },
      background: { default: p.surface, paper: p.canvas },
      text: { primary: p.ink, secondary: p.muted },
      divider: p.edge,
      action: { hover: p.tint, selected: p.tint },
    },
    components: {
      ...rounded.components,
      // biome-ignore lint/style/useNamingConvention: MUI component theme slot.
      MuiCssBaseline: {
        styleOverrides: {
          ':root body:has(.icon-workbench)': { backgroundColor: p.surface },
          ':root .icon-workbench': {
            '--ink': p.ink,
            '--muted': p.muted,
            '--edge': p.edge,
            '--panel': p.canvas,
            '--active': p.accent,
            '--tint': p.tint,
            '--on-active': '#fff',
          },
        },
      },
    },
  });
}
const voidThemeOptions: ThemeOptions = {
  ...rounded,
  palette: {
    mode: 'dark',
    primary: { main: voidPalette.accent, contrastText: voidPalette.onAccent },
    background: { default: voidPalette.surface, paper: voidPalette.canvas },
    text: { primary: voidPalette.ink, secondary: voidPalette.muted },
    divider: voidPalette.edge,
    action: { hover: voidPalette.hover, selected: voidPalette.tint },
  },
};
const themes = {
  'light-snow': lightEdition(lightPalettes['light-snow']),
  'light-paper': lightEdition(lightPalettes['light-paper']),
  dark: createTheme({ ...rounded, palette: { mode: 'dark' } }),
  'dark-void': createTheme({
    ...voidThemeOptions,
    components: {
      ...rounded.components,
      // biome-ignore lint/style/useNamingConvention: MUI component theme slot.
      MuiOutlinedInput: {
        styleOverrides: {
          root: { borderRadius: 10 },
          notchedOutline: { borderColor: voidPalette.controlEdge },
        },
      },
      // biome-ignore lint/style/useNamingConvention: MUI component theme slot.
      MuiCssBaseline: {
        styleOverrides: {
          ':root[data-treeglyph-scheme="dark-void"] body:has(.icon-workbench)':
            { backgroundColor: voidPalette.surface, colorScheme: 'dark' },
          ':root[data-treeglyph-scheme="dark-void"] .icon-workbench': {
            '--ink': voidPalette.ink,
            '--muted': voidPalette.muted,
            '--edge': voidPalette.edge,
            '--control-edge': voidPalette.controlEdge,
            '--panel': voidPalette.canvas,
            '--active': voidPalette.accent,
            '--tint': voidPalette.tint,
            '--on-active': voidPalette.onAccent,
          },
        },
      },
    },
  }),
  light: createTheme({ ...rounded, palette: { mode: 'light' } }),
};
export function useAppearance() {
  return useSyncExternalStore(
    appearanceStore.subscribe,
    appearanceStore.snapshot
  );
}
export function TreeGlyphTheme({ children }: { children: ReactNode }) {
  const appearance = useAppearance();
  const systemDark = useMediaQuery('(prefers-color-scheme: dark)', {
    noSsr: true,
  });
  const scheme =
    appearance === 'system' ? (systemDark ? 'dark' : 'light') : appearance;
  useLayoutEffect(() => {
    document.documentElement.dataset.treeglyphScheme = scheme;
  }, [scheme]);
  return <ThemeProvider theme={themes[scheme]}>{children}</ThemeProvider>;
}
