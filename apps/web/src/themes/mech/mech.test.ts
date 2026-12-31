import { HOLES, type HoleIndex } from '@etg/gebeta-rules';
import { describe, expect, it, test } from 'vitest';
import type { StampedEvent } from '../../scene/feedback/feedbackStore';
import { FLARE_S, cupGlow, type GlowInput } from './glow';
import { FULL_OPEN, LEAVES, REST_OPEN, clearRadius, leafSwing, shutterTarget } from './iris';
import { headPlacement } from '../../scene/board/headGeometry';
import { holeCenter, storeCenter, type Vec3 } from '../../scene/layout';
import { CUPS, EYE_FLARE_S, GLANCE, bowlLight, cupAt, eyeLevel, headYaw, watched } from './life';

const xz = (p: Vec3): [number, number] => [p[0], p[2]];

const quiet = (patch: Partial<GlowInput> = {}): GlowInput => ({ playable: new Set(), suggested: null, hover: null, events: [], at: 100, clock: 0, ...patch });

test('a cup nobody can play and nothing has touched is dark', () => {
  for (let cup = 0; cup < 14; cup++) expect(cupGlow(cup, quiet())).toBe(0);
});

test('a playable cup breathes between low and high, never dark and never as bright as a flare', () => {
  const playable = new Set<HoleIndex>([3]);
  const seen = Array.from({ length: 40 }, (_, i) => cupGlow(3, quiet({ playable, clock: i * 0.1 })));
  expect(Math.min(...seen)).toBeGreaterThan(0.3);
  expect(Math.max(...seen)).toBeLessThan(0.8);
  expect(Math.max(...seen) - Math.min(...seen)).toBeGreaterThan(0.3);
  // Its neighbour, which cannot be played, stays dark.
  expect(cupGlow(4, quiet({ playable }))).toBe(0);
});

test('the cup under the pointer and the suggested cup stand out from the other playable ones', () => {
  const playable = new Set<HoleIndex>([2, 3]);
  expect(cupGlow(2, quiet({ playable, hover: 2 }))).toBeGreaterThan(cupGlow(3, quiet({ playable, hover: 2 })));
  expect(cupGlow(2, quiet({ playable, suggested: 2 }))).toBeGreaterThan(cupGlow(3, quiet({ playable, suggested: 2 })));
});

test('a cup flares as a stone lands in it and fades out', () => {
  const landed: StampedEvent = { id: 1, kind: 'landed', hole: 5, at: 100 };
  const at = (age: number) => cupGlow(5, quiet({ events: [landed], at: 100 + age }));
  expect(at(0)).toBeGreaterThan(1.4);
  expect(at(FLARE_S / 2)).toBeLessThan(at(0));
  expect(at(FLARE_S / 2)).toBeGreaterThan(0);
  expect(at(FLARE_S + 0.01)).toBe(0);
  // Only that cup.
  expect(cupGlow(6, quiet({ events: [landed], at: 100 }))).toBe(0);
  expect(cupGlow(12, quiet({ events: [landed], at: 100 }))).toBe(0);
});

test('a capture lights the capturing player’s store and not the other', () => {
  const captured: StampedEvent = { id: 2, kind: 'captured', hole: 4, by: 1, count: 4, at: 100 };
  expect(cupGlow(13, quiet({ events: [captured] }))).toBeGreaterThan(1.4);
  expect(cupGlow(12, quiet({ events: [captured] }))).toBe(0);
  expect(cupGlow(4, quiet({ events: [captured] }))).toBe(0);
});

test('the iris: the leaves’ swing and the clear opening are each other’s inverse', () => {
  for (const open of [0, 0.1, REST_OPEN, 0.5, FULL_OPEN, 1]) expect(clearRadius(leafSwing(open))).toBeCloseTo(open, 9);
  // Out-of-range openings are held to shut and fully open.
  expect(leafSwing(-1)).toBe(0);
  expect(leafSwing(2)).toBeCloseTo(Math.PI / 2, 9);
  expect(LEAVES).toBeGreaterThanOrEqual(6);
});

test('a store’s shutter rests a little open and opens wide for a capture, a passing stone or the reckoning', () => {
  expect(shutterTarget(-1, false, false)).toBe(REST_OPEN);
  expect(REST_OPEN).toBeGreaterThan(0);
  expect(REST_OPEN).toBeLessThan(0.5);
  expect(shutterTarget(0.2, false, false)).toBe(FULL_OPEN);
  expect(shutterTarget(-1, true, false)).toBe(FULL_OPEN);
  expect(shutterTarget(-1, false, true)).toBe(FULL_OPEN);
  // Long after the capture it has closed again.
  expect(shutterTarget(2.5, false, false)).toBe(REST_OPEN);
});

describe('the machine at rest', () => {
  it('knows which cup a point is over, as the layout places them', () => {
    for (let h = 0; h < HOLES; h++) {
      const [x, , z] = holeCenter(h as HoleIndex);
      expect(cupAt(x, z)).toBe(h);
    }
    expect(cupAt(...xz(storeCenter(0)))).toBe(HOLES);
    expect(cupAt(...xz(storeCenter(1)))).toBe(HOLES + 1);
    // Between two cups, and out on the deck's end beside a store, there is no cup.
    expect(cupAt(0, 0)).toBe(-1);
    expect(cupAt(3.75, 1.1)).toBe(-1);
  });

  it('lights a cup by the stones lying in it, not by those in the air', () => {
    const [x, , z] = holeCenter(3);
    const lying: Vec3[] = [0, 1, 2].map((i) => [x + i * 0.05, -0.3, z]);
    const flying: Vec3 = [x, 0.6, z];
    const light = bowlLight([...lying, flying, undefined], new Float32Array(CUPS));
    expect(light[3]).toBeCloseTo(3 / 7);
    expect([...light].filter((v) => v > 0)).toHaveLength(1);
    const full = bowlLight(
      Array.from({ length: 12 }, (): Vec3 => [x, -0.3, z]),
      new Float32Array(CUPS),
    );
    expect(full[3]).toBe(1);
  });

  it('turns a head toward the arm by a glance and no more', () => {
    const b = headPlacement('B');
    const a = headPlacement('A');
    expect(headYaw(b.position[0], b.turn, null)).toBe(0);
    // Straight down the board's middle is straight ahead for both heads.
    expect(headYaw(b.position[0], b.turn, [0, 0, 0])).toBeCloseTo(0);
    expect(headYaw(a.position[0], a.turn, [0, 0, 0])).toBeCloseTo(0);
    // A head turned by θ faces (cos θ, 0, −sin θ): end B's looks toward +z with a negative turn, end A's with a positive one.
    expect(headYaw(b.position[0], b.turn, [-2.5, 0, 0.575])).toBeLessThan(0);
    expect(headYaw(a.position[0], a.turn, [2.5, 0, 0.575])).toBeGreaterThan(0);
    // Never past a glance, however near the arm comes.
    expect(Math.abs(headYaw(b.position[0], b.turn, [-5, 0, 1.2]))).toBe(GLANCE);
  });

  it('watches the stones the arm holds, else where it reaches, else nothing', () => {
    const positions: Vec3[] = [[1, 2, 3]];
    expect(watched({ held: [0], reach: [9, 9, 9] }, positions)).toEqual([1, 2, 3]);
    expect(watched({ held: [], reach: [9, 9, 9] }, positions)).toEqual([9, 9, 9]);
    expect(watched({ held: [], reach: null }, positions)).toBeNull();
  });

  it('burns the eyes of whoever is to move, and flares them on a capture', () => {
    const waiting = eyeLevel({ toMove: false, sinceCapture: null, clock: 0 });
    const moving = eyeLevel({ toMove: true, sinceCapture: null, clock: 0 });
    expect(moving).toBeGreaterThan(waiting * 2);
    expect(eyeLevel({ toMove: false, sinceCapture: 0, clock: 0 })).toBeGreaterThan(moving);
    expect(eyeLevel({ toMove: false, sinceCapture: EYE_FLARE_S, clock: 0 })).toBe(waiting);
  });
});
