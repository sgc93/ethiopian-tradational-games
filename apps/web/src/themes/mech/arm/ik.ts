import type { Player } from '@etg/gebeta-rules';
import { BLUEPRINT } from '../../../scene/board/blueprint';
import type { Vec3 } from '../../../scene/layout';

/**
 * The sowing arm's measures, in board units, for an arm on the board's −z side (on the +z side
 * it is the same arm mirrored). A carriage rides a slim rail fixed under the edge of the board's
 * top; a turntable on the carriage, standing just clear of the board, carries a shoulder, an
 * upper arm, a forearm and a three-finger gripper that always hangs straight down.
 */
export const ARM = {
  /** The rail runs along the outside of the board's side, just under the top's edge. */
  railZ: -(BLUEPRINT.body.halfWidth + 0.06),
  railY: -0.12,
  /** The turntable stands this far out, clear of the board. */
  shoulderZ: -(BLUEPRINT.body.halfWidth + 0.24),
  /** How far the carriage can travel either way from the middle. */
  travel: 3.4,
  /** The shoulder's height above the board's top. */
  shoulderY: 0.3,
  upper: 1.45,
  fore: 1.35,
  /** From the wrist down to the fingertips. */
  grip: 0.46,
} as const;

export interface ArmPose {
  /** The carriage's place along the rail (x). */
  slide: number;
  /** The turntable's turn about the vertical; 0 looks across the board (+z). */
  yaw: number;
  /** The upper arm's angle above the level. */
  shoulder: number;
  /** How far the forearm is bent down from the upper arm's line. */
  elbow: number;
  /** How far the gripper is bent down from the forearm's line, so that it hangs plumb. */
  wrist: number;
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/** Where the shoulder is for a carriage at `slide`. */
export function shoulderAt(slide: number): Vec3 {
  return [slide, ARM.shoulderY, ARM.shoulderZ];
}

/**
 * The joint angles that put the fingertips at `tip` with the gripper hanging straight down, for
 * a carriage at `slide`. A point out of reach is reached for as far as the arm goes.
 */
export function solveArm(tip: Vec3, slide: number): ArmPose {
  const [bx, by, bz] = shoulderAt(slide);
  const wx = tip[0] - bx;
  const wy = tip[1] + ARM.grip - by;
  const wz = tip[2] - bz;
  const flat = Math.hypot(wx, wz);
  const yaw = flat < 1e-6 ? 0 : Math.atan2(wx, wz);
  const d = clamp(Math.hypot(flat, wy), Math.abs(ARM.upper - ARM.fore) + 0.02, ARM.upper + ARM.fore - 0.02);
  // The elbow-up answer of the two.
  const lift = Math.atan2(wy, flat);
  const shoulder = lift + Math.acos(clamp((ARM.upper ** 2 + d * d - ARM.fore ** 2) / (2 * ARM.upper * d), -1, 1));
  const inner = Math.acos(clamp((ARM.upper ** 2 + ARM.fore ** 2 - d * d) / (2 * ARM.upper * ARM.fore), -1, 1));
  const elbow = Math.PI - inner;
  const fore = shoulder - elbow;
  return { slide, yaw, shoulder, elbow, wrist: Math.PI / 2 + fore };
}

/** Where the fingertips are for a pose: the arm's forward kinematics, the check on `solveArm`. */
export function tipOf(pose: ArmPose): Vec3 {
  const [bx, by, bz] = shoulderAt(pose.slide);
  const fore = pose.shoulder - pose.elbow;
  const down = fore - pose.wrist;
  const out = ARM.upper * Math.cos(pose.shoulder) + ARM.fore * Math.cos(fore) + ARM.grip * Math.cos(down);
  const up = ARM.upper * Math.sin(pose.shoulder) + ARM.fore * Math.sin(fore) + ARM.grip * Math.sin(down);
  return [bx + out * Math.sin(pose.yaw), by + up, bz + out * Math.cos(pose.yaw)];
}

/** Where the carriage should stand to serve a point: abreast of it, within the rail's travel. */
export function slideFor(x: number): number {
  return clamp(x, -ARM.travel, ARM.travel);
}

/** The fingertips' place at rest: folded high over the rail at the middle of the board, out of the cups' way. */
export const REST_TIP: Vec3 = [0, 0.95, ARM.shoulderZ + 0.34];

/** Which side of the board the arm works from: −1 is −z, +1 is +z. */
export type Side = -1 | 1;

/** The side away from the camera: player 0 sits at +z, so their camera's far side is −z. */
export function farSide(seat: Player): Side {
  return seat === 0 ? -1 : 1;
}

/** How long the arm takes to fold and sink out of sight, and as long again to come up. */
export const STOW_S = 0.5;

export interface Stowing {
  side: Side;
  /** 0 up and working, 1 sunk under the board. */
  stow: number;
}

/**
 * One step of the arm changing sides: on the wrong side it sinks; once it is fully sunk it is on
 * the other rail; on the right side it rises.
 */
export function stowStep(now: Stowing, want: Side, delta: number): Stowing {
  const step = delta / STOW_S;
  if (now.side !== want) {
    const stow = Math.min(1, now.stow + step);
    return stow >= 1 ? { side: want, stow: 1 } : { side: now.side, stow };
  }
  return { side: now.side, stow: Math.max(0, now.stow - step) };
}
