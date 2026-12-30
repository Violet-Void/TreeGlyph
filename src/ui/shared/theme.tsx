import { createTheme, ThemeProvider, useMediaQuery } from '@mui/material';
import { type ReactNode, useLayoutEffect, useSyncExternalStore } from 'react';
import Browser from 'webextension-polyfill';
import { createAppearanceStore } from '@/shared/appearance';
import { type LightPalette, lightPalettes } from '@/shared/light-palettes';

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
function lightEdition(p: LightPalette) {
  return createTheme({
    palette: {
      mode: 'light',
      primary: { main: p.accent, contrastText: '#fff' },
      background: { default: p.surface, paper: p.canvas },
      text: { primary: p.ink, secondary: p.muted },
      divider: p.edge,
      action: { hover: p.tint, selected: p.tint },
    },
    components: {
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
const themes = {
  'light-snow': lightEdition(lightPalettes['light-snow']),
  'light-paper': lightEdition(lightPalettes['light-paper']),
  dark: createTheme({ palette: { mode: 'dark' } }),
  light: createTheme({ palette: { mode: 'light' } }),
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
