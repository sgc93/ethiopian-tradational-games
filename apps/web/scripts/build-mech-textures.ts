// Builds the machine theme's pictures from their sources in docs/design/mech/sources (made with
// Magnific; see the manifest beside them) into public/themes/mech, at the sizes a phone should
// download:
//   plate-{color,normal,rough}.webp  the armour plate the board and the arm are made of (tiles)
//   rock-{color,normal}.webp         the desert floor (tiles)
//   horizon.webp                     the mesas on the horizon, with the picture's own sky cut away
//   ring.webp                        the ringed structure that stands in the sky
// A source that is missing is skipped with a warning, so the rest can still be built.
// Usage: node scripts/build-mech-textures.ts
import { existsSync, mkdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

interface Raw {
  data: Buffer;
  info: { width: number; height: number; channels: number };
}
interface Img {
  resize(width: number, height?: number, options?: object): Img;
  removeAlpha(): Img;
  ensureAlpha(): Img;
  greyscale(): Img;
  linear(a: number | number[], b: number | number[]): Img;
  stats(): Promise<{ channels: { mean: number }[] }>;
  blur(sigma: number): Img;
  trim(options?: object): Img;
  extract(region: { left: number; top: number; width: number; height: number }): Img;
  metadata(): Promise<{ width?: number; height?: number }>;
  raw(): Img;
  webp(options: object): Img;
  toBuffer(options: { resolveWithObject: true }): Promise<Raw>;
  toFile(file: string): Promise<{ size: number }>;
}
type Sharp = (input: Uint8Array | string, options?: object) => Img;

const here = import.meta.dirname;
const sharp = createRequire(resolve(here, '../../../tools/assets/package.json'))('sharp') as Sharp;
const SOURCES = resolve(here, '../../../docs/design/mech/sources');
const OUT = resolve(here, '../public/themes/mech');
mkdirSync(OUT, { recursive: true });

const kb = (file: string) => `${(statSync(file).size / 1024).toFixed(0)} KB`;
const source = (name: string): string | null => {
  const file = resolve(SOURCES, name);
  if (existsSync(file)) return file;
  console.warn(`missing: ${name}`);
  return null;
};

/**
 * The generator's roughness maps come out nearly black (a mirror) with their detail in a narrow
 * range: the detail is kept and stretched about a mean that suits the material.
 */
const ROUGH = { mean: 0.62, gain: 4 };

async function tile(name: string, out: string, size: number, options: { quality: number; kind?: 'rough' | 'normal' }) {
  const file = source(name);
  if (!file) return;
  let img = sharp(file).removeAlpha().resize(size, size, { kernel: 'lanczos3' });
  if (options.kind === 'rough') {
    const { channels } = await sharp(file).removeAlpha().greyscale().stats();
    img = img.greyscale().linear(ROUGH.gain, ROUGH.mean * 255 - channels[0]!.mean * ROUGH.gain);
  }
  if (options.kind === 'normal') {
    // A flat surface must read as straight up: the generator's maps lean a little, which would tilt every highlight.
    const { channels } = await sharp(file).removeAlpha().stats();
    img = img.linear([1, 1, 1], [127.5 - channels[0]!.mean, 127.5 - channels[1]!.mean, 0]);
  }
  const to = resolve(OUT, out);
  await img.webp({ quality: options.quality, smartSubsample: true }).toFile(to);
  console.log(`${out}: ${size} px, ${kb(to)}`);
}

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * The horizon strip with its sky cut away: the picture's sky is not the game's, so each pixel is
 * kept by how far it is from the sky's colour above it (the mesas are darker and redder), and
 * everything in the top rows goes. The ground at the bottom is kept whole.
 */
async function horizon() {
  const file = source('horizon.png');
  if (!file) return;
  const width = 2048;
  const height = 512;
  // The picture's outer edges carry a pale border: a sliver is cut from each side.
  const meta = await sharp(file).metadata();
  const cut = Math.round(meta.width! * 0.025);
  const { data, info } = await sharp(file)
    .removeAlpha()
    .extract({ left: cut, top: 0, width: meta.width! - cut * 2, height: meta.height! })
    .resize(width, height, { kernel: 'lanczos3', fit: 'fill' })
    .raw()
    .toBuffer({ resolveWithObject: true });
  // The sky's colour for each column: the mean of the rows near the top, smoothed along the strip.
  const skyRows = Math.round(height * 0.06);
  const sky = new Float32Array(width * 3);
  for (let x = 0; x < width; x++) {
    for (let y = 2; y < 2 + skyRows; y++) for (let j = 0; j < 3; j++) sky[x * 3 + j] = sky[x * 3 + j]! + data[(y * width + x) * info.channels + j]! / skyRows;
  }
  const smooth = new Float32Array(width * 3);
  const reach = 48;
  for (let x = 0; x < width; x++) {
    for (let j = 0; j < 3; j++) {
      let sum = 0;
      for (let d = -reach; d <= reach; d++) sum += sky[((x + d + width) % width) * 3 + j]!;
      smooth[x * 3 + j] = sum / (reach * 2 + 1);
    }
  }
  // Where each column's land begins: the first row from which land holds for a run of rows. A
  // lone streak of odd sky does not count, and a column out of step with its neighbours is brought
  // back into line, so no pillar of sky is left standing.
  const landAt = (x: number, y: number): number => {
    const k = (y * width + x) * info.channels;
    const r = data[k]!;
    const g = data[k + 1]!;
    const b = data[k + 2]!;
    const luma = 0.3 * r + 0.5 * g + 0.2 * b;
    const skyLuma = 0.3 * smooth[x * 3]! + 0.5 * smooth[x * 3 + 1]! + 0.2 * smooth[x * 3 + 2]!;
    const far = Math.hypot(r - smooth[x * 3]!, g - smooth[x * 3 + 1]!, b - smooth[x * 3 + 2]!);
    // Land is warmer than the sky, or darker; the sky paling toward the horizon is neither.
    return Math.max(smoothstep(22, 60, far) * smoothstep(2, 16, r - b), smoothstep(14, 40, skyLuma - luma));
  };
  const run = 10;
  const first = new Float32Array(width).fill(height);
  for (let x = 0; x < width; x++) {
    for (let y = 0; y + run < height; y++) {
      let sum = 0;
      for (let d = 0; d < run; d++) sum += landAt(x, y + d);
      if (sum / run > 0.7) {
        first[x] = y;
        break;
      }
    }
  }
  const top = new Float32Array(width);
  const span = 4;
  for (let x = 0; x < width; x++) {
    const near: number[] = [];
    for (let d = -span; d <= span; d++) near.push(first[Math.min(width - 1, Math.max(0, x + d))]!);
    near.sort((p, q) => p - q);
    top[x] = near[span]!;
  }
  // The strip is mirrored where it repeats, so its two ends must not stand up as a post: the last
  // columns take the skyline of the land just inside them.
  const margin = 40;
  for (let x = 0; x < margin; x++) {
    top[x] = Math.max(top[x]!, top[margin]!);
    top[width - 1 - x] = Math.max(top[width - 1 - x]!, top[width - 1 - margin]!);
  }
  const out = Buffer.alloc(width * height * 4);
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) {
      const k = (y * width + x) * info.channels;
      const o = (y * width + x) * 4;
      out[o] = data[k]!;
      out[o + 1] = data[k + 1]!;
      out[o + 2] = data[k + 2]!;
      out[o + 3] = Math.round(255 * smoothstep(top[x]! - 1.5, top[x]! + 2.5, y));
    }
  }
  const to = resolve(OUT, 'horizon.webp');
  await sharp(out, { raw: { width, height, channels: 4 } }).webp({ quality: 80, alphaQuality: 80 }).toFile(to);
  console.log(`horizon.webp: ${width}×${height}, ${kb(to)}`);
}

async function ring() {
  const file = source('ring.png');
  if (!file) return;
  const to = resolve(OUT, 'ring.webp');
  await sharp(file).ensureAlpha().trim().resize(1024, undefined, { kernel: 'lanczos3' }).webp({ quality: 80, alphaQuality: 85 }).toFile(to);
  console.log(`ring.webp: ${kb(to)}`);
}

await tile('plate.png', 'plate-color.webp', 1024, { quality: 82 });
await tile('plate-normal.png', 'plate-normal.webp', 1024, { quality: 88, kind: 'normal' });
await tile('plate-rough.png', 'plate-rough.webp', 512, { quality: 80, kind: 'rough' });
await tile('rock.png', 'rock-color.webp', 1024, { quality: 72 });
await tile('rock-normal.png', 'rock-normal.webp', 1024, { quality: 68, kind: 'normal' });
await horizon();
await ring();
