import * as THREE from 'three';
import { BLUEPRINT } from '../../scene/board/blueprint';

/**
 * The band round the machine board's side, drawn in code (nothing is downloaded): the carved
 * board's stepped zigzag, kept as a raised rail with a channel of light running through it, the
 * stepped pyramids as dark recesses either side of it, and a row of cooling slots beneath.
 *
 * One tile is one repeat of the band wide and the whole side tall. It is drawn three times over
 * the same shapes: as colour, as height (for the normals) and as the light the channel gives off.
 */
const W = 256;
const H = 384;

type Layer = 'colour' | 'height' | 'glow';

/** Shades for each layer: the plate itself, what stands proud of it, what is cut into it, and the slots. */
const INK: Record<Layer, { plate: string; raised: string; cut: string; slot: string; channel: string; copper: string }> = {
  colour: { plate: '#cdbd9e', raised: '#d9cbb0', cut: '#4a4238', slot: '#2b2620', channel: '#3a2a12', copper: '#5e9d92' },
  height: { plate: '#808080', raised: '#c8c8c8', cut: '#3c3c3c', slot: '#141414', channel: '#606060', copper: '#808080' },
  glow: { plate: '#000', raised: '#000', cut: '#000', slot: '#000', channel: '#fff', copper: '#000' },
};

/** The rows of the tile, as shares of its height from the top: the board's top edge is at 0. */
export const BAND_ROWS = { top: 0.15, beam: 0.185, zigTop: 0.25, zigBottom: 0.62, lowerBeam: 0.675, slotsTop: 0.72, slotsBottom: 0.82, bottom: 0.86 } as const;

function steppedPyramid(ctx: CanvasRenderingContext2D, cx: number, base: number, height: number, halfBase: number, steps: number, up: boolean) {
  for (let i = 0; i < steps; i++) {
    const half = halfBase * (1 - i / steps);
    const stepH = height / steps;
    const y = up ? base - (i + 1) * stepH : base + i * stepH;
    ctx.fillRect(cx - half, y, half * 2, stepH + 0.5);
  }
}

function draw(layer: Layer): HTMLCanvasElement {
  const ink = INK[layer];
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const y = (share: number) => share * H;
  ctx.fillStyle = ink.plate;
  ctx.fillRect(0, 0, W, H);

  // The band's field is sunk a little below the plate above and below it.
  ctx.fillStyle = layer === 'colour' ? '#b9a98a' : layer === 'height' ? '#6c6c6c' : '#000';
  ctx.fillRect(0, y(BAND_ROWS.top), W, y(BAND_ROWS.bottom) - y(BAND_ROWS.top));

  // The two beams that frame the main row.
  ctx.fillStyle = ink.raised;
  ctx.fillRect(0, y(BAND_ROWS.top), W, y(BAND_ROWS.beam) - y(BAND_ROWS.top));
  ctx.fillRect(0, y(BAND_ROWS.zigBottom) + 6, W, y(BAND_ROWS.lowerBeam) - y(BAND_ROWS.zigBottom) - 6);
  ctx.fillRect(0, y(BAND_ROWS.slotsBottom) + 4, W, y(BAND_ROWS.bottom) - y(BAND_ROWS.slotsBottom) - 4);

  // The stepped pyramids: one standing under each peak, one hanging over each valley (the tile's edges).
  const zt = y(BAND_ROWS.zigTop);
  const zb = y(BAND_ROWS.zigBottom);
  const rise = zb - zt;
  ctx.fillStyle = ink.cut;
  steppedPyramid(ctx, W / 2, zb, rise * 0.62, W * 0.29, 5, true);
  for (const cx of [0, W]) steppedPyramid(ctx, cx, zt, rise * 0.62, W * 0.29, 5, false);

  // The zigzag rail: up to the peak at the middle of the tile and down again.
  const rail = (width: number, style: string) => {
    ctx.strokeStyle = style;
    ctx.lineWidth = width;
    ctx.lineJoin = 'miter';
    ctx.beginPath();
    ctx.moveTo(-W / 2, zt + 10);
    ctx.lineTo(0, zb - 10);
    ctx.lineTo(W / 2, zt + 10);
    ctx.lineTo(W, zb - 10);
    ctx.lineTo(W * 1.5, zt + 10);
    ctx.stroke();
  };
  rail(26, ink.raised);
  rail(9, ink.channel);

  // Cooling slots under the lower beam.
  ctx.fillStyle = ink.slot;
  const st = y(BAND_ROWS.slotsTop);
  const sb = y(BAND_ROWS.slotsBottom);
  for (let i = 0; i < 16; i++) ctx.fillRect(i * (W / 16) + 4, st, W / 16 - 8, sb - st);

  // Oxidised copper where the plates meet: one seam a tile, and a thin line under the top beam.
  if (layer !== 'glow') {
    ctx.fillStyle = layer === 'colour' ? ink.copper : '#505050';
    ctx.globalAlpha = layer === 'colour' ? 0.55 : 1;
    ctx.fillRect(0, 0, 2.5, y(BAND_ROWS.top));
    ctx.fillRect(0, y(BAND_ROWS.bottom), 2.5, H - y(BAND_ROWS.bottom));
    ctx.fillRect(0, y(BAND_ROWS.beam), W, 1.5);
    ctx.globalAlpha = 1;
    // A fastener at each end of the tile, on the plate above the band.
    ctx.fillStyle = layer === 'colour' ? '#6f6452' : '#b0b0b0';
    for (const fx of [16, W - 16]) {
      ctx.beginPath();
      ctx.arc(fx, y(BAND_ROWS.top) * 0.5, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  return canvas;
}

/** Turns a height picture into a tangent-space normal map: white stands proud, black is cut in. */
function normalsFrom(height: HTMLCanvasElement, strength: number): HTMLCanvasElement {
  const src = height.getContext('2d')!.getImageData(0, 0, W, H).data;
  const out = document.createElement('canvas');
  out.width = W;
  out.height = H;
  const ctx = out.getContext('2d')!;
  const image = ctx.createImageData(W, H);
  // A small blur first, so an edge is a slope and not a cliff one texel wide.
  const h = new Float32Array(W * H);
  for (let py = 0; py < H; py++) {
    for (let px = 0; px < W; px++) {
      let sum = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const x = (px + dx + W) % W;
          const yy = Math.min(H - 1, Math.max(0, py + dy));
          sum += src[(yy * W + x) * 4]!;
        }
      }
      h[py * W + px] = sum / (9 * 255);
    }
  }
  const at = (x: number, yy: number) => h[Math.min(H - 1, Math.max(0, yy)) * W + ((x + W) % W)]!;
  for (let py = 0; py < H; py++) {
    for (let px = 0; px < W; px++) {
      const dx = (at(px - 1, py) - at(px + 1, py)) * strength;
      // The picture's rows run down while the map's v runs up.
      const dy = (at(px, py + 1) - at(px, py - 1)) * strength;
      const l = Math.hypot(dx, dy, 1);
      const k = (py * W + px) * 4;
      image.data[k] = Math.round(((dx / l) * 0.5 + 0.5) * 255);
      image.data[k + 1] = Math.round(((dy / l) * 0.5 + 0.5) * 255);
      image.data[k + 2] = Math.round(((1 / l) * 0.5 + 0.5) * 255);
      image.data[k + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return out;
}

export interface BandTextures {
  colour: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
  glow: THREE.CanvasTexture;
}

/** The band's three maps, repeating once for each of the carved band's repeats round the board. */
export function makeBandTextures(): BandTextures {
  const height = draw('height');
  const wrap = (canvas: HTMLCanvasElement, srgb: boolean) => {
    const t = new THREE.CanvasTexture(canvas);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.ClampToEdgeWrapping;
    t.repeat.set(BLUEPRINT.band.repeats, 1);
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { colour: wrap(draw('colour'), true), normal: wrap(normalsFrom(height, 5), false), glow: wrap(draw('glow'), false) };
}
