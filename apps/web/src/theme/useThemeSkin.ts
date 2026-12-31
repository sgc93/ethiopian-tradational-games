import { useEffect } from 'react';
import type { ThemeId } from './theme';
import { useTheme } from './useTheme';

/**
 * The stylesheet that dresses the interface for a theme, beyond the carved theme's own (which is
 * the base every theme starts from). Fetched only when its theme is chosen.
 */
const SKINS: Partial<Record<ThemeId, () => Promise<unknown>>> = {
  mech: () => import('../themes/mech/ui.css'),
};

/**
 * Dresses the interface for the theme in use: names the theme on the document's root (the
 * skin's rules are all under `[data-theme='…']`) and fetches the theme's skin. A skin that cannot
 * be fetched leaves the carved theme's interface over the theme's scene: plain, but all there.
 */
export function useThemeSkin(): void {
  const theme = useTheme();
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    void SKINS[theme]?.().catch(() => undefined);
  }, [theme]);
}
