// Sums the gzip size of everything the app ships (dist/, without source maps) and fails if it is
// over the 3 MB first-load budget from the design (§6): people on Ethiopian mobile data must not
// have to wait for a heavy download.
//
// A second theme's files (dist/themes/<name>/) are not in the first download: they are fetched
// only when that theme is worn. Each theme has its own budget instead, counted the way a device
// pays for it: the files every device fetches, plus the larger of the two detail levels.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const BUDGET = 3_000_000;
const THEME_BUDGET = 2_000_000;
const dist = fileURLToPath(new URL('../dist/', import.meta.url));

function files(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

const sizes = files(dist)
  .filter((f) => !f.endsWith('.map'))
  .map((f) => ({ file: relative(dist, f).split(sep).join('/'), bytes: gzipSync(readFileSync(f), { level: 9 }).length }))
  .sort((a, b) => b.bytes - a.bytes);

const kb = (n) => `${(n / 1024).toFixed(1)} KB`;
const sum = (list) => list.reduce((total, s) => total + s.bytes, 0);
let failed = false;

const first = sizes.filter((s) => !s.file.startsWith('themes/'));
for (const s of first.slice(0, 10)) console.log(`${kb(s.bytes).padStart(10)}  ${s.file}`);
console.log(`\n${first.length} files, ${kb(sum(first))} gzip in the first download (budget ${kb(BUDGET)})`);
if (sum(first) > BUDGET) {
  console.error(`Over budget by ${kb(sum(first) - BUDGET)}.`);
  failed = true;
}

const themes = [...new Set(sizes.filter((s) => s.file.startsWith('themes/')).map((s) => s.file.split('/')[1]))];
for (const theme of themes) {
  const own = sizes.filter((s) => s.file.startsWith(`themes/${theme}/`));
  const level = (name) => own.filter((s) => new RegExp(`-${name}\\.[a-z0-9]+$`).test(s.file));
  const shared = own.filter((s) => !level('full').includes(s) && !level('half').includes(s));
  const total = sum(shared) + Math.max(sum(level('full')), sum(level('half')));
  console.log(`\ntheme "${theme}": ${own.length} files; a device fetches ${kb(total)} gzip (budget ${kb(THEME_BUDGET)})`);
  for (const s of own.slice(0, 6)) console.log(`${kb(s.bytes).padStart(10)}  ${s.file}`);
  if (total > THEME_BUDGET) {
    console.error(`Theme "${theme}" is over budget by ${kb(total - THEME_BUDGET)}.`);
    failed = true;
  }
}

if (failed) process.exit(1);
