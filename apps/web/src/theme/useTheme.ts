import { useApp } from '../state/store';
import { urlOptions } from '../urlOptions';
import type { ThemeId } from './theme';

/** The theme in use: the address's `?theme=` when given (for checking a look), else the saved setting. */
export function useTheme(): ThemeId {
  const saved = useApp((s) => s.settings.theme);
  return urlOptions.theme ?? saved;
}
