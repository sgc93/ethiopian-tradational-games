/**
 * The looks the game can wear. `classic` is the carved wanza board in the highland yard. `mech`
 * is the same game as a machine on a desert world: armour plate, crystal stones, an arm that sows.
 * The rules, the layout and the camera are the same in both; only what is drawn differs.
 */
export type ThemeId = 'classic' | 'mech';

export const THEMES: readonly ThemeId[] = ['classic', 'mech'];

export const DEFAULT_THEME: ThemeId = 'classic';
