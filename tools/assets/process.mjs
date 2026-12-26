// Builds the game's textures from textures.json: `node process.mjs [id ...]` (all when none are given).
// Each source is made seamless, graded, resized and saved as WebP, with normal and roughness maps
// derived from its luminance (and the height itself where asked for), or, for "pbr-" outputs, taken from the material
// maps extracted from the tile with Magnific (docs/design/scene/sources/pbr). Outputs go to apps/web/public/textures/<id>-<kind>.webp.
import { readFileSync, mkdirSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { grade, heightOf, heightToNormal, makeSeamless, roughnessFromHeight } from './lib.mjs';
import { procedural } from './procedural.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const OUT = resolve(here, '../../apps/web/public/textures');
const entries = JSON.parse(readFileSync(resolve(here, 'textures.json'), 'utf8'));
const wanted = process.argv.slice(2);

const dims = (size) => (Array.isArray(size) ? size : [size, size]);

/**
 * A normal map from the material maps extracted from the entry's own tile (`entry.pbr` is their
 * path without the "-normal.png" ending). The extractor's map is turned to the convention the
 * rest of these textures use by checking it against a normal map made here from its height.
 */
async function pbrNormal(entry, file) {
  const [w, h] = dims(entry.normalSize ?? entry.size);
  const base = resolve(here, entry.pbr);
  const { data, info } = await sharp(`${base}-normal.png`).removeAlpha().resize(w, h, { fit: 'fill' }).raw().toBuffer({ resolveWithObject: true });
  const ours = heightToNormal(await heightOf(sharp(`${base}-height.png`), [w, h]), 2);
  const agree = [0, 0];
  for (let i = 0; i < w * h; i++) for (const k of [0, 1]) agree[k] += (data[i * info.channels + k] - 128) * (ours[i * 3 + k] - 128);
  const sign = agree.map((a) => (a < 0 ? -1 : 1));
  const strength = entry.normalStrength ?? 1;
  const out = Buffer.alloc(w * h * 3);
  for (let i = 0; i < w * h; i++) {
    const x = ((data[i * info.channels] - 128) / 127) * sign[0] * strength;
    const y = ((data[i * info.channels + 1] - 128) / 127) * sign[1] * strength;
    const z = Math.max(0.05, (data[i * info.channels + 2] - 128) / 127);
    const l = Math.hypot(x, y, z);
    out[i * 3] = Math.round((x / l) * 127 + 128);
    out[i * 3 + 1] = Math.round((y / l) * 127 + 128);
    out[i * 3 + 2] = Math.round((z / l) * 127 + 128);
  }
  await sharp(out, { raw: { width: w, height: h, channels: 3 } }).webp({ quality: 84 }).toFile(file);
}

/** The extracted roughness as a grey map about mid-grey: where the surface is duller or shinier than its own average. */
async function pbrRough(entry, file) {
  const [w, h] = dims(entry.roughSize ?? entry.size);
  const { data } = await sharp(`${resolve(here, entry.pbr)}-roughness.png`).removeAlpha().greyscale().resize(w, h, { fit: 'fill' }).raw().toBuffer({ resolveWithObject: true });
  let mean = 0;
  for (let i = 0; i < w * h; i++) mean += data[i] / (w * h);
  const gain = entry.roughGain ?? 1.5;
  const out = Buffer.alloc(w * h);
  for (let i = 0; i < w * h; i++) out[i] = Math.round(Math.min(255, Math.max(0, 128 + (data[i] - mean) * gain)));
  await sharp(out, { raw: { width: w, height: h, channels: 1 } }).webp({ quality: 85 }).toFile(file);
}

async function build(entry) {
  const [w, h] = dims(entry.size);
  let image = entry.source.startsWith('procedural:')
    ? procedural[entry.source.slice('procedural:'.length)](w, h)
    : sharp(resolve(here, entry.source), { density: 300 }).removeAlpha().resize(w, h, { fit: 'cover' });
  if (entry.seamless) image = await makeSeamless(image);
  if (entry.grade) {
    // Materialise the graded pixels: sharp orders operations itself, so a later greyscale would run first.
    const { data, info } = await grade(image, entry.grade).raw().toBuffer({ resolveWithObject: true });
    image = sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } });
  }
  const outputs = entry.outputs ?? ['color'];
  const written = [];
  for (const kind of outputs) {
    const file = resolve(OUT, `${entry.id}-${kind.replace('pbr-', '')}.webp`);
    if (kind === 'color') {
      await image.clone().webp({ quality: entry.quality ?? 82 }).toFile(file);
    } else if (kind === 'pbr-normal') {
      await pbrNormal(entry, file);
    } else if (kind === 'pbr-rough') {
      await pbrRough(entry, file);
    } else {
      const height = await heightOf(image, kind === 'normal' ? (entry.normalSize ?? entry.size) : (entry.roughSize ?? entry.size));
      if (kind === 'normal') {
        const data = heightToNormal(height, entry.normalStrength ?? 2);
        await sharp(data, { raw: { width: height.width, height: height.height, channels: 3 } }).webp({ quality: 80 }).toFile(file);
      } else if (kind === 'height') {
        // The grey height itself, for shading the cut parts of a carving darker.
        await sharp(height.data, { raw: { width: height.width, height: height.height, channels: 1 } }).webp({ quality: 85 }).toFile(file);
      } else if (kind === 'rough') {
        const data = roughnessFromHeight(height, entry.rough ?? {});
        await sharp(data, { raw: { width: height.width, height: height.height, channels: 1 } }).webp({ quality: 85 }).toFile(file);
      } else {
        throw new Error(`${entry.id}: unknown output ${kind}`);
      }
    }
    written.push(`${entry.id}-${kind.replace('pbr-', '')}.webp ${Math.round(statSync(file).size / 1024)} KB`);
  }
  console.log(written.join('   '));
}

mkdirSync(OUT, { recursive: true });
for (const entry of entries) {
  if (wanted.length && !wanted.includes(entry.id)) continue;
  await build(entry);
}
