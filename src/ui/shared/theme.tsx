import { createTheme, ThemeProvider, useMediaQuery } from '@mui/material';
import { type ReactNode, useLayoutEffect, useSyncExternalStore } from 'react';
import Browser from 'webextension-polyfill';
import { createAppearanceStore, isAppearance } from '@/shared/appearance';

// Only extension pages read their previous MUI preference. Never touch the
// host page's localStorage or change its CSS/OS color mode.
function initialPageMode() {
  try {
    const saved = localStorage.getItem('mui-mode');
    return isAppearance(saved) ? saved : undefined;
  } catch {
    return undefined;
  }
}
export const appearanceStore = createAppearanceStore(
  () => Browser.storage,
  initialPageMode()
);
const themes = {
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
