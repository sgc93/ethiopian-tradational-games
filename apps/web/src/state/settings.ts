import { DEFAULT_RULES, type Rules } from '@etg/gebeta-rules';
import { DEFAULT_THEME, type ThemeId } from '../theme/theme';

export type Language = 'am' | 'en';
export type Speed = 'normal' | 'fast' | 'skip';

export interface Settings {
  language: Language;
  sound: boolean;
  speed: Speed;
  showCounts: boolean;
  fixedCamera: boolean;
  /** The look the game wears. */
  theme: ThemeId;
  /** The rules the next game is started under. */
  rules: Rules;
}

export const LANGUAGES: readonly Language[] = ['am', 'en'];
export const SPEEDS: readonly Speed[] = ['normal', 'fast', 'skip'];

export interface DeviceEnv {
  languages: readonly string[];
  reducedMotion: boolean;
}

export function defaultSettings(env: DeviceEnv): Settings {
  return {
    language: env.languages.some((l) => l.toLowerCase().startsWith('am')) ? 'am' : 'en',
    sound: true,
    speed: env.reducedMotion ? 'fast' : 'normal',
    showCounts: true,
    fixedCamera: false,
    theme: DEFAULT_THEME,
    rules: DEFAULT_RULES,
  };
}

/** What the browser says about the device; safe to call where there is no window. */
export function deviceEnv(): DeviceEnv {
  if (typeof window === 'undefined') return { languages: [], reducedMotion: false };
  return {
    languages: navigator.languages?.length ? navigator.languages : [navigator.language],
    reducedMotion: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
  };
}
