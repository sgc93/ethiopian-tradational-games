import { HOLES } from '@etg/gebeta-rules';
import { BLUEPRINT } from '../../scene/board/blueprint';
import type { HandCue } from '../../scene/handCue';
import type { Vec3 } from '../../scene/layout';

/**
 * What the machine does when nobody asks it to: the small signs of life that make it a thing
 * standing there and not a picture of one. Its eyes burn for whoever is to move, its heads turn
 * to watch the arm, its cups are lit by the stones lying in them.
 */

const { cups, stores } = BLUEPRINT;
export const CUPS = HOLES + 2;

/**
 * Which of the fourteen cups a point is over (the twelve holes by number, then player 0's store
 * and player 1's), or −1 over the deck between them. The same division of the deck as its shader's.
 */
export function cupAt(x: number, z: number): number {
  if (Math.abs(x) > 3.02) {
    const inStore = Math.hypot(Math.abs(x) - stores.x, z) <= stores.diameter / 2;
    return inStore ? (x > 0 ? HOLES : HOLES + 1) : -1;
  }
  const col = Math.min(5, Math.max(0, Math.floor(x + 3)));
  const row = z > 0 ? 1 : -1;
  if (Math.hypot(x - (col - 2.5), z - row * cups.rowZ) > cups.diameter / 2) return -1;
  return row > 0 ? col : HOLES - 1 - col;
}

/** A cup with this many stones in it is as lit by them as it gets. */
const FULL_LIGHT = 7;

/**
 * How lit each cup's walls are by the stones lying in it, 0 to 1, written into `out`. A stone in
 * the air (above the deck) lights nothing.
 */
export function bowlLight(positions: readonly (Vec3 | undefined)[], out: Float32Array): Float32Array {
  out.fill(0);
  for (const p of positions) {
    if (!p || p[1] > 0.02) continue;
    const cup = cupAt(p[0], p[2]);
    if (cup >= 0) out[cup] = out[cup]! + 1;
  }
  for (let i = 0; i < out.length; i++) out[i] = Math.min(1, out[i]! / FULL_LIGHT);
  return out;
}

/** What the heads watch: the stones the arm holds, or the place it is reaching for. Nothing when it rests. */
export function watched(cue: HandCue, positions: readonly (Vec3 | undefined)[]): Vec3 | null {
  for (const id of cue.held) {
    const p = positions[id];
    if (p) return p;
  }
  return cue.reach;
}

/** A head turns no farther than this from straight ahead, in radians: a glance, not a stare. */
export const GLANCE = 0.2;

/**
 * How far a head at `headX` turns from its mounting (`base`, its turn about the vertical) to
 * glance at a point on the board: a share of the true angle, held within `GLANCE`. Zero with
 * nothing to watch.
 */
export function headYaw(headX: number, base: number, target: Vec3 | null): number {
  if (!target) return 0;
  // A head turned by θ about the vertical faces (cos θ, 0, −sin θ).
  const facing = Math.atan2(-target[2], target[0] - headX);
  let delta = facing - base;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  return Math.min(GLANCE, Math.max(-GLANCE, delta * 0.55));
}

/** An eye flares for this long after its player captures. */
export const EYE_FLARE_S = 0.9;

/**
 * How brightly a head's eyes burn, as a multiple of their painted light: low while its player
 * waits, high and slowly breathing while it is its player's move, and a flare when its player
 * captures. `sinceCapture` is the seconds since that player's last capture, or null.
 */
export function eyeLevel(input: { toMove: boolean; sinceCapture: number | null; clock: number }): number {
  let level = input.toMove ? 1.05 + 0.25 * Math.sin(input.clock * 2.1) : 0.4;
  const age = input.sinceCapture;
  if (age !== null && age >= 0 && age < EYE_FLARE_S) level += 2.2 * (1 - age / EYE_FLARE_S) ** 2;
  return level;
}
