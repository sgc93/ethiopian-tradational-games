import { HOLES, type HoleIndex, type Player } from '@etg/gebeta-rules';
import { expect, test } from 'vitest';
import { handSlot, holeCenter, storeCenter, type Vec3 } from '../../../scene/layout';
import { ARM, REST_TIP, STOW_S, farSide, slideFor, solveArm, stowStep, tipOf, type Stowing } from './ik';

const close = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Every place the fingertips are sent in a game, as the −z arm sees them (the +z arm sees the mirror image). */
function reaches(): Vec3[] {
  const points: Vec3[] = [REST_TIP];
  for (let h = 0; h < HOLES; h++) {
    const [x, , z] = holeCenter(h as HoleIndex);
    points.push([x, 0.12, z], [x, 0.12, -z]);
    for (let i = 0; i < 6; i++) {
      const slot = handSlot(h as HoleIndex, i);
      points.push(slot, [slot[0], slot[1], -slot[2]]);
    }
  }
  for (const player of [0, 1] as Player[]) points.push(storeCenter(player));
  return points;
}

test('the arm reaches every cup, every hand slot and both stores with its fingertips', () => {
  for (const tip of reaches()) {
    const pose = solveArm(tip, slideFor(tip[0]));
    expect(close(tipOf(pose), tip), `tip ${tip.map((n) => n.toFixed(2))}`).toBeLessThan(1e-6);
  }
});

test('the gripper hangs straight down wherever the arm is', () => {
  for (const tip of reaches()) {
    const pose = solveArm(tip, slideFor(tip[0]));
    expect(pose.shoulder - pose.elbow - pose.wrist).toBeCloseTo(-Math.PI / 2, 9);
  }
});

test('the elbow is above the line from shoulder to wrist, never folded through the board', () => {
  for (const tip of reaches()) {
    const pose = solveArm(tip, slideFor(tip[0]));
    expect(pose.elbow).toBeGreaterThan(0);
    expect(pose.elbow).toBeLessThan(Math.PI);
    // The elbow itself stays above the board's top.
    expect(ARM.shoulderY + ARM.upper * Math.sin(pose.shoulder)).toBeGreaterThan(0.2);
  }
});

test('a point out of reach is reached for, not answered with nonsense', () => {
  const pose = solveArm([0, 0.5, 9], 0);
  for (const angle of Object.values(pose)) expect(Number.isFinite(angle)).toBe(true);
  const tip = tipOf(pose);
  // As far as the arm goes, straight towards the point.
  expect(tip[0]).toBeCloseTo(0, 6);
  expect(tip[2]).toBeGreaterThan(1);
});

test('the carriage stays on its rail', () => {
  expect(slideFor(-9)).toBe(-ARM.travel);
  expect(slideFor(9)).toBe(ARM.travel);
  expect(slideFor(1.5)).toBe(1.5);
});

test('the arm works from the side away from the camera', () => {
  // Player 0 sits at +z, so the far side is −z, and the other way round.
  expect(farSide(0)).toBe(-1);
  expect(farSide(1)).toBe(1);
});

test('changing sides: the arm sinks where it is, changes rail only when fully sunk, then rises', () => {
  let s: Stowing = { side: -1, stow: 0 };
  const sides: number[] = [];
  let sunk = false;
  for (let t = 0; t < STOW_S * 2 + 0.2; t += 1 / 60) {
    const before = s;
    s = stowStep(s, 1, 1 / 60);
    if (before.side !== s.side) {
      // The moment it changes rail it is out of sight.
      expect(s.stow).toBe(1);
      sunk = true;
    }
    sides.push(s.side);
  }
  expect(sunk).toBe(true);
  expect(s).toEqual({ side: 1, stow: 0 });
  // One change of side, not a flicker.
  expect(sides.filter((side, i) => i > 0 && side !== sides[i - 1]).length).toBe(1);
});

test('an arm already on the right side just stays up', () => {
  expect(stowStep({ side: 1, stow: 0 }, 1, 0.016)).toEqual({ side: 1, stow: 0 });
});
