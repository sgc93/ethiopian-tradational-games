// Builds the interface's art from the generated source images in docs/design/ui/sources (see the
// manifest beside them) into apps/web/src/ui/art. The sources are 1–2 k pictures of brass fittings
// and leather; the interface needs them a few dozen pixels across, so every output here is small:
//
//   crest.webp    the brass medal of the ibex, for the crest
//   bezel.webp    the notched brass ring of a round button
//   corner.webp   the stepped brass fitting on a panel's corner (drawn for the top-left)
//   plaque.webp   a button's brass rim as a nine-slice: 36 px corners, a 6 px middle
//   frame.webp    a panel's brass rim as a nine-slice, swept from the plaque's own moulding
//   band.webp     two repeats of the board's carved band cast in brass, as a tile
//   grain.webp    hide grain as light and dark over nothing, to lay on any ground
//
// Run from tools/assets: node ui-art.mjs
import { mkdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const SRC = fileURLToPath(new URL('../../docs/design/ui/sources/', import.meta.url));
const OUT = fileURLToPath(new URL('../../apps/web/src/ui/art/', import.meta.url));
mkdirSync(OUT, { recursive: true });

const rgba = async (name) => {
  const { data, info } = await sharp(SRC + name).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, w: info.width, h: info.height };
};
const fromRaw = (data, w, h) => sharp(data, { raw: { width: w, height: h, channels: 4 } });

/** The box that holds everything at least half opaque. */
function bounds({ data, w, h }) {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (data[(y * w + x) * 4 + 3] >= 128) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  return { left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
}

const done = [];
async function save(image, name, options) {
  await image.webp({ effort: 6, ...options }).toFile(OUT + name);
  const meta = await sharp(OUT + name).metadata();
  done.push(`${name.padEnd(13)} ${String(meta.width).padStart(4)} × ${String(meta.height).padEnd(4)} ${(statSync(OUT + name).size / 1024).toFixed(1)} KB`);
}

/** A picture cut to its opaque box and fitted into a square of `size`. */
async function cutout(name, size) {
  const im = await rgba(name);
  return fromRaw(im.data, im.w, im.h).extract(bounds(im)).resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } });
}

// ---------- the crest ----------
// The medal fills its picture to the edge, so it is cut to a clean circle rather than to its own alpha.
{
  const size = 256;
  const medal = await sharp(SRC + 'crest.png').ensureAlpha().resize(size, size).png().toBuffer();
  const disc = Buffer.from(`<svg width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2 - 1.2}" fill="#fff"/></svg>`);
  await save(sharp(medal).composite([{ input: disc, blend: 'dest-in' }]), 'crest.webp', { quality: 86, alphaQuality: 90 });
}

// ---------- the bezel and the corner fitting ----------
await save(await cutout('bezel.png', 144), 'bezel.webp', { quality: 84, alphaQuality: 90 });
await save(await cutout('corner.png', 96), 'corner.webp', { quality: 84, alphaQuality: 90 });

// ---------- the plaque: a nine-slice of the button's rim ----------
// The corner slice is 112 source px (the 83 px cut corner and the 30 px rim); each of the nine
// pieces is resized on its own, so the slice lines stay exact at 36 | 6 | 36.
const PLAQUE = { corner: 112, middle: 16, out: 36, outMiddle: 6 };
const plaque = await rgba('plaque.png');
const plaqueBox = bounds(plaque);
{
  const { corner: c, middle: m, out: o, outMiddle: om } = PLAQUE;
  const b = plaqueBox;
  const xs = [
    [b.left, c, o],
    [b.left + Math.round(b.width / 2 - m / 2), m, om],
    [b.left + b.width - c, c, o],
  ];
  const ys = [
    [b.top, c, o],
    [b.top + Math.round(b.height / 2 - m / 2), m, om],
    [b.top + b.height - c, c, o],
  ];
  const pieces = [];
  let top = 0;
  for (const [sy, sh, oh] of ys) {
    let left = 0;
    for (const [sx, sw, ow] of xs) {
      const input = await fromRaw(plaque.data, plaque.w, plaque.h).extract({ left: sx, top: sy, width: sw, height: sh }).resize(ow, oh, { fit: 'fill' }).png().toBuffer();
      pieces.push({ input, left, top });
      left += ow;
    }
    top += oh;
  }
  const size = 2 * o + om;
  await save(sharp({ create: { width: size, height: size, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(pieces), 'plaque.webp', {
    quality: 88,
    alphaQuality: 95,
  });
}

// ---------- the frame: the plaque's moulding swept round a square ----------
// Each side keeps its own light: the top of the moulding is bright, the bottom is in shade.
{
  const R = 34; // the moulding's width in the source, with the shadow it throws on the leather
  const b = plaqueBox;
  const cx = b.left + Math.round(b.width / 2);
  const cy = b.top + Math.round(b.height / 2);
  const SPAN = 60;
  const profile = (at) => {
    const out = [];
    for (let d = 0; d < R; d++) {
      const sum = [0, 0, 0, 0];
      for (let k = -SPAN; k <= SPAN; k++) {
        const [x, y] = at(d, k);
        const i = (y * plaque.w + x) * 4;
        for (let ch = 0; ch < 4; ch++) sum[ch] += plaque.data[i + ch];
      }
      out.push(sum.map((v) => v / (2 * SPAN + 1)));
    }
    return out;
  };
  const sides = {
    top: profile((d, k) => [cx + k, b.top + d]),
    bottom: profile((d, k) => [cx + k, b.top + b.height - 1 - d]),
    left: profile((d, k) => [b.left + d, cy + k]),
    right: profile((d, k) => [b.left + b.width - 1 - d, cy + k]),
  };
  const n = 3 * R;
  const data = Buffer.alloc(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const dist = { top: y, bottom: n - 1 - y, left: x, right: n - 1 - x };
      const side = Object.keys(dist).reduce((a, k) => (dist[k] < dist[a] ? k : a));
      if (dist[side] >= R) continue;
      const px = sides[side][dist[side]];
      // The last rows of the profile are the shadow on the leather: let it fade out rather than end.
      const fade = Math.min(1, (R - dist[side]) / 5);
      const i = (y * n + x) * 4;
      data[i] = px[0];
      data[i + 1] = px[1];
      data[i + 2] = px[2];
      data[i + 3] = 255 * fade;
    }
  await save(fromRaw(data, n, n).resize(36, 36), 'frame.webp', { quality: 88, alphaQuality: 95 });
}

// ---------- the band ----------
// The strip repeats every 418 source px (measured by autocorrelation of its zigzag); the tile is
// two repeats, with its last stretch faded into what comes before its start so the ends meet.
{
  const im = await rgba('band.png');
  const PERIOD = 418;
  const tile = { left: 180, top: 57, width: PERIOD * 2, height: 413 };
  const FADE = 20;
  const data = Buffer.alloc(tile.width * tile.height * 4);
  for (let y = 0; y < tile.height; y++)
    for (let x = 0; x < tile.width; x++) {
      const a = ((tile.top + y) * im.w + tile.left + x) * 4;
      const b = a - tile.width * 4;
      const t = Math.max(0, (x - (tile.width - FADE)) / FADE);
      const i = (y * tile.width + x) * 4;
      for (let ch = 0; ch < 3; ch++) data[i + ch] = im.data[a + ch] * (1 - t) + im.data[b + ch] * t;
      data[i + 3] = 255;
    }
  const height = 28;
  await save(fromRaw(data, tile.width, tile.height).removeAlpha().resize(Math.round((tile.width * height) / tile.height), height, { fit: 'fill' }), 'band.webp', { quality: 84 });
}

// ---------- the grain ----------
// The hide's creases and mottling without its colour, as a warm veil that is thin in the creases
// and thicker on the raised grain, so the same tile lies over dark leather and oxblood alike. The
// colour is one flat cream and only the opacity varies: noise in three colour channels cost 130 KB,
// this costs about 20.
{
  const N = 256;
  const grey = (blur) => {
    const s = sharp(SRC + 'leather.png').greyscale().resize(N, N);
    return (blur ? s.blur(blur) : s).raw().toBuffer();
  };
  const [sharpL, fine, broad] = await Promise.all([grey(0), grey(3.4), grey(19)]);
  let v = new Float32Array(N * N);
  for (let i = 0; i < v.length; i++) v[i] = sharpL[i] - fine[i] + 0.35 * (fine[i] - broad[i]);
  // Made to tile: across, then down, each time taking the half-shifted copy near the edges.
  const weight = (p) => Math.min(1, (1 - Math.abs((2 * p) / N - 1)) / 0.3);
  for (const axis of ['x', 'y']) {
    const next = new Float32Array(N * N);
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const a = weight(axis === 'x' ? x : y);
        const sx = axis === 'x' ? (x + N / 2) % N : x;
        const sy = axis === 'y' ? (y + N / 2) % N : y;
        next[y * N + x] = v[y * N + x] * a + v[sy * N + sx] * (1 - a);
      }
    v = next;
  }
  const deviation = Math.sqrt(v.reduce((s, n) => s + n * n, 0) / v.length);
  const data = Buffer.alloc(N * N * 4);
  for (let i = 0; i < v.length; i++) {
    data[i * 4] = 255;
    data[i * 4 + 1] = 204;
    data[i * 4 + 2] = 164;
    data[i * 4 + 3] = Math.max(0, Math.min(64, (v[i] / deviation + 1.1) * 9));
  }
  await save(fromRaw(data, N, N), 'grain.webp', { quality: 50, alphaQuality: 50 });
}

console.log(done.join('\n'));
