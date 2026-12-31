// Builds the game's Walia ibex head from the carved model in docs/design/board/models/ibex-head.glb
// (made from the owner's reference photographs; see the manifest beside it). The model has about
// 290,000 triangles and a 4096 px colour atlas, far more than a phone should download, so for each
// detail level this:
//   1. moves the model into head-local units (u forward to the muzzle, v up from the board's top,
//      w sideways), at the blueprint's height, and flares the neck's foot into the board's top;
//   2. trims it to a triangle budget, keeping its uvs;
//   3. bakes the full model's surface normals into a normal map on those uvs, so the trimmed mesh
//      still shows every cut of the carving;
//   4. grades the colour atlas to the board's own wood and scales it down.
// Outputs: public/models/ibex-head-<detail>.bin and public/textures/ibex-head-{color,normal}-<detail>.webp.
//
// The machine theme's head (docs/design/mech/models/mech-head.glb) goes through the same steps
// with `--theme mech`, except that it keeps its own painted colour and its own foot (it is bolted
// to the board, not carved from it). Its outputs are public/themes/mech/head-<detail>.bin and
// head-{color,normal}-<detail>.webp.
// Usage: node scripts/build-heads.ts [--theme mech] [full|half]...
import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';
import data from '../src/scene/board/board-dimensions.json' with { type: 'json' };
import type { Blueprint } from '../src/scene/board/blueprint.ts';
import { encodeHead, type PackedMesh } from '../src/scene/board/headPack.ts';
import { WOOD_SATURATION, WOOD_TINT } from '../src/scene/board/woodGrade.ts';
import { imageOf, meshOf, readGlb } from './lib/glb.ts';

interface Raw {
  data: Buffer;
  info: { width: number; height: number; channels: number };
}
interface Img {
  resize(width: number, height: number, options?: object): Img;
  removeAlpha(): Img;
  raw(): Img;
  webp(options: object): Img;
  toBuffer(options: { resolveWithObject: true }): Promise<Raw>;
  toFile(file: string): Promise<{ size: number }>;
}
type Sharp = (input: Uint8Array | string, options?: object) => Img;

const here = import.meta.dirname;
// sharp lives with the other asset tools.
const sharp = createRequire(resolve(here, '../../../tools/assets/package.json'))('sharp') as Sharp;

const WOOD = resolve(here, '../public/textures/wood-color.webp');

interface HeadBuild {
  source: string;
  model(detail: string): string;
  colour(detail: string): string;
  normal(detail: string): string;
  /** Grade the atlas to the board's wood, and flare the neck's foot into the board's top. */
  carved: boolean;
  /** Quarter turns about the vertical that bring the model's muzzle to +x. */
  quarterTurns: number;
  /** WebP quality of the normal and colour pictures. Plate and rivets cost more bytes than carving does. */
  quality: { normal: number; colour: number };
}

const BUILDS: Record<string, HeadBuild> = {
  classic: {
    source: resolve(here, '../../../docs/design/board/models/ibex-head.glb'),
    model: (d) => resolve(here, `../public/models/ibex-head-${d}.bin`),
    colour: (d) => resolve(here, `../public/textures/ibex-head-color-${d}.webp`),
    normal: (d) => resolve(here, `../public/textures/ibex-head-normal-${d}.webp`),
    carved: true,
    quarterTurns: 0,
    quality: { normal: 88, colour: 80 },
  },
  mech: {
    source: resolve(here, '../../../docs/design/mech/models/mech-head.glb'),
    model: (d) => resolve(here, `../public/themes/mech/head-${d}.bin`),
    colour: (d) => resolve(here, `../public/themes/mech/head-color-${d}.webp`),
    normal: (d) => resolve(here, `../public/themes/mech/head-normal-${d}.webp`),
    carved: false,
    quarterTurns: 0,
    quality: { normal: 70, colour: 74 },
  },
};

const args = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  const i = args.indexOf(name);
  return i < 0 ? undefined : args.splice(i, 2)[1];
};
const themeName = flag('--theme') ?? 'classic';
const found = BUILDS[themeName];
if (!found) throw new Error(`no head for theme "${themeName}"`);
const build: HeadBuild = found;
// `--turn n` overrides the quarter turns, for finding which way a new model faces.
const quarterTurns = Number(flag('--turn') ?? build.quarterTurns);

/** Triangles and texture size for each detail level. */
export const BUDGET = { full: { triangles: 30000, texture: 2048 }, half: { triangles: 12000, texture: 1024 } } as const;
/** The normals are baked at this size and scaled down from it, so no small triangle is missed. */
const BAKE = 2048;
/** The head's colour carries the shade of its own carving, so its lit wood is set a little above the board's to read as the same wood. */
const HEAD_LIFT = 1.12;
/** The neck's foot sinks this far into the board's top so the two meet without a seam. */
const FOOT_SINK = 0.04;
/**
 * The neck's foot flares into the board's top at its two sides, as the reference carving's does
 * (image 01): below this height the surface eases outward along a quarter circle, by up to this
 * much. Front and back are left alone, where the store's rim and the board's end are.
 */
const FLARE = { height: 0.34, reach: 0.3 };

const bp = data as unknown as Blueprint;

type V3 = [number, number, number];

/** Area-weighted vertex normals, shared by every vertex at the same point so uv seams do not show. */
function smoothNormals(position: Float32Array, index: Uint32Array): Float32Array {
  const verts = position.length / 3;
  const groups = new Map<string, number>();
  const group = new Uint32Array(verts);
  for (let i = 0; i < verts; i++) {
    const key = `${Math.round(position[i * 3]! * 2e4)},${Math.round(position[i * 3 + 1]! * 2e4)},${Math.round(position[i * 3 + 2]! * 2e4)}`;
    let g = groups.get(key);
    if (g === undefined) {
      g = i;
      groups.set(key, i);
    }
    group[i] = g;
  }
  const acc = new Float64Array(verts * 3);
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t]! * 3;
    const b = index[t + 1]! * 3;
    const c = index[t + 2]! * 3;
    const ux = position[b]! - position[a]!;
    const uy = position[b + 1]! - position[a + 1]!;
    const uz = position[b + 2]! - position[a + 2]!;
    const vx = position[c]! - position[a]!;
    const vy = position[c + 1]! - position[a + 1]!;
    const vz = position[c + 2]! - position[a + 2]!;
    const n: V3 = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    for (const v of [index[t]!, index[t + 1]!, index[t + 2]!]) {
      const g = group[v]! * 3;
      acc[g] = acc[g]! + n[0];
      acc[g + 1] = acc[g + 1]! + n[1];
      acc[g + 2] = acc[g + 2]! + n[2];
    }
  }
  const out = new Float32Array(verts * 3);
  for (let i = 0; i < verts; i++) {
    const g = group[i]! * 3;
    const l = Math.hypot(acc[g]!, acc[g + 1]!, acc[g + 2]!) || 1;
    out[i * 3] = acc[g]! / l;
    out[i * 3 + 1] = acc[g + 1]! / l;
    out[i * 3 + 2] = acc[g + 2]! / l;
  }
  return out;
}

/** The model in head-local units: as tall as the blueprint's head, its length centred where the blueprint's is. */
function toHeadLocal(source: Float32Array): Float32Array {
  // Turned about the vertical so the muzzle points along +x.
  const position = new Float32Array(source.length);
  const turn = (quarterTurns * Math.PI) / 2;
  const cos = Math.round(Math.cos(turn));
  const sin = Math.round(Math.sin(turn));
  for (let i = 0; i < source.length; i += 3) {
    position[i] = source[i]! * cos + source[i + 2]! * sin;
    position[i + 1] = source[i + 1]!;
    position[i + 2] = -source[i]! * sin + source[i + 2]! * cos;
  }
  const min: V3 = [Infinity, Infinity, Infinity];
  const max: V3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < position.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k]!, position[i + k]!);
      max[k] = Math.max(max[k]!, position[i + k]!);
    }
  }
  const side = bp.heads.outlines.side;
  const us = side.map((p) => p[0]);
  const uMid = (Math.min(...us) + Math.max(...us)) / 2;
  const scale = bp.heads.height / (max[1] - min[1]);
  const out = new Float32Array(position.length);
  for (let i = 0; i < position.length; i += 3) {
    out[i] = (position[i]! - (min[0] + max[0]) / 2) * scale + uMid;
    out[i + 1] = (position[i + 1]! - min[1]) * scale - FOOT_SINK;
    out[i + 2] = (position[i + 2]! - (min[2] + max[2]) / 2) * scale;
  }
  if (!build.carved) return out;
  // The flare is measured out from the middle of the foot.
  let footU = 0;
  let footCount = 0;
  for (let i = 0; i < out.length; i += 3) {
    if (out[i + 1]! > FLARE.height) continue;
    footU += out[i]!;
    footCount++;
  }
  footU /= footCount;
  for (let i = 0; i < out.length; i += 3) {
    const t = Math.min(1, Math.max(0, out[i + 1]! / FLARE.height));
    if (t >= 1) continue;
    const du = out[i]! - footU;
    const dw = out[i + 2]!;
    const far = Math.hypot(du, dw) || 1;
    // A quarter circle: level where it meets the board, upright where it meets the neck.
    const ease = 1 - Math.sqrt(1 - (1 - t) ** 2);
    const push = FLARE.reach * ease * (dw / far) ** 2;
    out[i] = out[i]! + (du / far) * push;
    out[i + 2] = out[i + 2]! + (dw / far) * push;
  }
  return out;
}

/** Trims the mesh to a triangle budget, keeping uvs (and so the seams of the atlas) in place. */
async function trim(position: Float32Array, uv: Float32Array, index: Uint32Array, triangles: number): Promise<{ position: Float32Array; uv: Float32Array; index: Uint32Array }> {
  await MeshoptSimplifier.ready;
  const [kept] = MeshoptSimplifier.simplifyWithAttributes(index, position, 3, uv, 2, [1, 1], null, triangles * 3, 0.05);
  const remap = new Map<number, number>();
  const outIndex = new Uint32Array(kept.length);
  for (let i = 0; i < kept.length; i++) {
    let v = remap.get(kept[i]!);
    if (v === undefined) {
      v = remap.size;
      remap.set(kept[i]!, v);
    }
    outIndex[i] = v;
  }
  const outPosition = new Float32Array(remap.size * 3);
  const outUv = new Float32Array(remap.size * 2);
  for (const [from, to] of remap) {
    outPosition.set(position.subarray(from * 3, from * 3 + 3), to * 3);
    outUv.set(uv.subarray(from * 2, from * 2 + 2), to * 2);
  }
  return { position: outPosition, uv: outUv, index: outIndex };
}

interface Field {
  size: number;
  /** Three floats a texel. */
  data: Float32Array;
  /** 1 where a triangle covers the texel. */
  mask: Uint8Array;
}

/** The model's normals drawn into its uvs: every triangle rasterised, each texel taking the normal under its centre. */
function bakeNormals(normal: Float32Array, uv: Float32Array, index: Uint32Array, size: number): Field {
  const out = new Float32Array(size * size * 3);
  const mask = new Uint8Array(size * size);
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t]!;
    const b = index[t + 1]!;
    const c = index[t + 2]!;
    const ax = uv[a * 2]! * size;
    const ay = uv[a * 2 + 1]! * size;
    const bx = uv[b * 2]! * size;
    const by = uv[b * 2 + 1]! * size;
    const cx = uv[c * 2]! * size;
    const cy = uv[c * 2 + 1]! * size;
    const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (area === 0) continue;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx)));
    const x1 = Math.min(size - 1, Math.ceil(Math.max(ax, bx, cx)));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy)));
    const y1 = Math.min(size - 1, Math.ceil(Math.max(ay, by, cy)));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const px = x + 0.5;
        const py = y + 0.5;
        const w0 = ((bx - px) * (cy - py) - (cx - px) * (by - py)) / area;
        const w1 = ((cx - px) * (ay - py) - (ax - px) * (cy - py)) / area;
        const w2 = 1 - w0 - w1;
        if (w0 < -1e-4 || w1 < -1e-4 || w2 < -1e-4) continue;
        const k = (y * size + x) * 3;
        for (let j = 0; j < 3; j++) out[k + j] = w0 * normal[a * 3 + j]! + w1 * normal[b * 3 + j]! + w2 * normal[c * 3 + j]!;
        mask[y * size + x] = 1;
      }
    }
  }
  // A triangle smaller than a texel can miss every centre: its corners still mark their texels.
  for (let v = 0; v < uv.length / 2; v++) {
    const x = Math.min(size - 1, Math.floor(uv[v * 2]! * size));
    const y = Math.min(size - 1, Math.floor(uv[v * 2 + 1]! * size));
    if (mask[y * size + x]) continue;
    out.set(normal.subarray(v * 3, v * 3 + 3), (y * size + x) * 3);
    mask[y * size + x] = 1;
  }
  return { size, data: out, mask };
}

/** Half the size, each texel the mean of the covered texels under it. */
function halve(f: Field): Field {
  const size = f.size / 2;
  const data = new Float32Array(size * size * 3);
  const mask = new Uint8Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let n = 0;
      const sum: V3 = [0, 0, 0];
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) {
        const k = (y * 2 + dy) * f.size + x * 2 + dx;
        if (!f.mask[k]) continue;
        n++;
        for (let j = 0; j < 3; j++) sum[j] = sum[j]! + f.data[k * 3 + j]!;
      }
      if (!n) continue;
      mask[y * size + x] = 1;
      for (let j = 0; j < 3; j++) data[(y * size + x) * 3 + j] = sum[j]! / n;
    }
  }
  return { size, data, mask };
}

/** Spreads the covered texels outward into the empty ones, so filtering at a chart's edge reads the chart and not a gap. */
function dilate(f: Field, passes: number): void {
  const { size, data } = f;
  let mask = f.mask;
  for (let pass = 0; pass < passes; pass++) {
    const next = new Uint8Array(mask);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const k = y * size + x;
        if (mask[k]) continue;
        let n = 0;
        const sum: V3 = [0, 0, 0];
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx;
            const yy = y + dy;
            if (xx < 0 || yy < 0 || xx >= size || yy >= size) continue;
            const q = yy * size + xx;
            if (!mask[q]) continue;
            n++;
            for (let j = 0; j < 3; j++) sum[j] = sum[j]! + data[q * 3 + j]!;
          }
        }
        if (!n) continue;
        next[k] = 1;
        for (let j = 0; j < 3; j++) data[k * 3 + j] = sum[j]! / n;
      }
    }
    mask = next;
  }
  f.mask = mask;
}

/** Unit normals as bytes, the way a normal map stores them; texels nothing reached point straight out of the page. */
function normalBytes(f: Field): Buffer {
  const out = Buffer.alloc(f.size * f.size * 3);
  for (let k = 0; k < f.size * f.size; k++) {
    let x = f.data[k * 3]!;
    let y = f.data[k * 3 + 1]!;
    let z = f.data[k * 3 + 2]!;
    const l = Math.hypot(x, y, z);
    if (!f.mask[k] || l === 0) [x, y, z] = [0, 0, 1];
    else [x, y, z] = [x / l, y / l, z / l];
    out[k * 3] = Math.round((x * 0.5 + 0.5) * 255);
    out[k * 3 + 1] = Math.round((y * 0.5 + 0.5) * 255);
    out[k * 3 + 2] = Math.round((z * 0.5 + 0.5) * 255);
  }
  return out;
}

const toLinear = Float64Array.from({ length: 256 }, (_, i) => {
  const c = i / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});
const toSrgb = (l: number) => Math.round(255 * Math.min(1, Math.max(0, l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055)));

/** The mean colour of the lit wood in an image (linear light): the texels not darker than 0.6 of the mean. */
function litMean(rgb: Buffer, channels: number, covered?: Uint8Array): V3 {
  const count = rgb.length / channels;
  const mean = (floor: number): { rgb: V3; luma: number } => {
    const sum: V3 = [0, 0, 0];
    let n = 0;
    for (let k = 0; k < count; k++) {
      if (covered && !covered[k]) continue;
      const r = toLinear[rgb[k * channels]!]!;
      const g = toLinear[rgb[k * channels + 1]!]!;
      const b = toLinear[rgb[k * channels + 2]!]!;
      if (0.3 * r + 0.5 * g + 0.2 * b < floor) continue;
      sum[0] += r;
      sum[1] += g;
      sum[2] += b;
      n++;
    }
    const out: V3 = [sum[0] / n, sum[1] / n, sum[2] / n];
    return { rgb: out, luma: 0.3 * out[0] + 0.5 * out[1] + 0.2 * out[2] };
  };
  return mean(mean(0).luma * 0.6).rgb;
}

/**
 * The atlas graded to the board's wood: each channel scaled (in linear light) so the head's lit
 * wood has the mean colour the body's shader gives the wood photograph.
 */
async function gradedAtlas(atlas: Uint8Array, covered: Uint8Array, size: number): Promise<Buffer> {
  const head = await sharp(atlas).removeAlpha().resize(size, size, { kernel: 'lanczos3' }).raw().toBuffer({ resolveWithObject: true });
  // A head that is not carved from the board's wood keeps the colour it was painted.
  if (!build.carved) {
    const plain = Buffer.alloc(size * size * 3);
    for (let k = 0; k < size * size; k++) for (let j = 0; j < 3; j++) plain[k * 3 + j] = head.data[k * head.info.channels + j]!;
    return plain;
  }
  const wood = await sharp(WOOD).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const w = litMean(wood.data, wood.info.channels);
  const grey = 0.3 * w[0] + 0.5 * w[1] + 0.2 * w[2];
  const target = w.map((c, k) => (grey + (c - grey) * WOOD_SATURATION) * WOOD_TINT[k]!) as V3;
  const own = litMean(head.data, head.info.channels, covered);
  const gain = target.map((c, k) => (c / own[k]!) * HEAD_LIFT) as V3;
  console.log(`  colour: head ${own.map((c) => c.toFixed(3))}, board ${target.map((c) => c.toFixed(3))}, gain ${gain.map((c) => c.toFixed(2))}`);
  const out = Buffer.alloc(size * size * 3);
  for (let k = 0; k < size * size; k++) {
    for (let j = 0; j < 3; j++) out[k * 3 + j] = toSrgb(toLinear[head.data[k * head.info.channels + j]!]! * gain[j]!);
  }
  return out;
}

const kb = (file: string) => `${(statSync(file).size / 1024).toFixed(0)} KB`;

const details = (args.length > 0 ? args : ['full', 'half']) as (keyof typeof BUDGET)[];
mkdirSync(dirname(build.model('full')), { recursive: true });

const started = Date.now();
const glb = readGlb(build.source);
const source = meshOf(glb);
const position = toHeadLocal(source.position);
const normal = smoothNormals(position, source.index);
console.log(`source: ${source.index.length / 3} triangles, ${position.length / 3} vertices`);
const baked = bakeNormals(normal, source.uv, source.index, BAKE);
const colour = await gradedAtlas(imageOf(glb), baked.mask, BAKE);

for (const detail of details) {
  const budget = BUDGET[detail];
  const low = await trim(position, source.uv, source.index, budget.triangles);
  const mesh: PackedMesh = {
    position: low.position,
    normal: smoothNormals(low.position, low.index),
    // glTF's uvs count down the image; three's count up it.
    uv: low.uv.map((x, i) => (i % 2 ? 1 - x : x)),
    index: low.index,
  };
  if (mesh.index.length / 3 > budget.triangles) throw new Error(`${detail}: ${mesh.index.length / 3} triangles, over the ${budget.triangles} budget`);
  const model = build.model(detail);
  writeFileSync(model, new Uint8Array(encodeHead(mesh)));

  let field: Field = { size: baked.size, data: new Float32Array(baked.data), mask: new Uint8Array(baked.mask) };
  while (field.size > budget.texture) field = halve(field);
  dilate(field, 16);
  const normals = build.normal(detail);
  await sharp(normalBytes(field), { raw: { width: field.size, height: field.size, channels: 3 } }).webp({ quality: build.quality.normal, smartSubsample: true }).toFile(normals);
  const colours = build.colour(detail);
  await sharp(colour, { raw: { width: BAKE, height: BAKE, channels: 3 } }).resize(budget.texture, budget.texture, { kernel: 'lanczos3' }).webp({ quality: build.quality.colour }).toFile(colours);
  console.log(`${detail}: ${mesh.index.length / 3} triangles, ${mesh.position.length / 3} vertices; model ${kb(model)}, normals ${kb(normals)}, colour ${kb(colours)}`);
}
console.log(`${((Date.now() - started) / 1000).toFixed(1)} s`);
