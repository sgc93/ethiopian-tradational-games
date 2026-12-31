import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';

const skin = readFileSync(resolve(__dirname, 'ui.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const base = readFileSync(resolve(__dirname, '../../ui/tokens.css'), 'utf8');

/** The selectors of every style rule in the sheet, with `@media` opened up and `@keyframes` left out. */
function selectors(css: string): string[] {
  const found: string[] = [];
  let depth = 0;
  let head = '';
  let inKeyframes = 0;
  for (const ch of css) {
    if (ch === '{') {
      const prelude = head.trim();
      head = '';
      depth++;
      if (inKeyframes) continue;
      if (prelude.startsWith('@keyframes')) inKeyframes = depth;
      else if (!prelude.startsWith('@')) found.push(...prelude.split(',').map((s) => s.trim()));
    } else if (ch === '}') {
      if (inKeyframes === depth) inKeyframes = 0;
      depth--;
      head = '';
    } else if (ch === ';') {
      head = '';
    } else {
      head += ch;
    }
  }
  return found;
}

test('every rule of the machine skin is under the machine theme, so the carved interface never sees it', () => {
  const all = selectors(skin);
  expect(all.length).toBeGreaterThan(40);
  for (const selector of all) expect(selector, selector).toContain("[data-theme='mech']");
});

test('its keyframes have names of their own', () => {
  const names = [...skin.matchAll(/@keyframes\s+([\w-]+)/g)].map((m) => m[1]);
  expect(names.length).toBeGreaterThan(0);
  for (const name of names) expect(name).toMatch(/^mech-/);
});

test('the tokens it re-colours are tokens the interface has', () => {
  const block = /:root\[data-theme='mech'\]\s*\{([^}]*)\}/.exec(skin)?.[1] ?? '';
  const names = [...block.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]);
  expect(names).toContain('--ink-950');
  expect(names).toContain('--band');
  // The light of the machine is the one token the skin adds.
  for (const name of names.filter((n) => n !== '--amber-glow')) expect(base, name).toContain(`${name}:`);
});

test('the players’ two accents are left as they are: the scene uses them too', () => {
  expect(skin).not.toMatch(/--(ember|moon)-\d+\s*:/);
});

test('it brings no picture of its own: only the theme’s plate, already fetched for the board', () => {
  const files = [...skin.matchAll(/url\(\s*['"]?([^'")]+)/g)].map((m) => m[1]).filter((u) => !u?.startsWith('data:'));
  expect(new Set(files)).toEqual(new Set(['/themes/mech/plate-color.webp']));
});
