import { HOLES, type HoleIndex } from '@etg/gebeta-rules';
import type { StampedEvent } from '../../scene/feedback/feedbackStore';

/** A cup's lights flare for this long after a stone lands in it, and a store's after a capture. */
export const FLARE_S = 0.7;
/** How lit the studs of a cup that can be played are: low, and breathing once every 1.6 s. */
const PLAYABLE = { low: 0.35, high: 0.75, period: 1.6 };

export interface GlowInput {
  playable: ReadonlySet<HoleIndex>;
  suggested: HoleIndex | null;
  hover: HoleIndex | null;
  events: readonly StampedEvent[];
  /** Now, on the feedback events' clock. */
  at: number;
  /** A running clock for the breathing. */
  clock: number;
}

/**
 * How lit a cup's contact studs and channel are, 0 to about 1.6: cups 0–11 are the twelve holes,
 * 12 and 13 the stores of players 0 and 1. A cup nobody can play and nothing has touched is dark.
 */
export function cupGlow(cup: number, input: GlowInput): number {
  let glow = 0;
  if (cup < HOLES) {
    const hole = cup as HoleIndex;
    if (input.playable.has(hole)) {
      const breath = 0.5 - 0.5 * Math.cos((input.clock / PLAYABLE.period) * Math.PI * 2);
      glow = PLAYABLE.low + (PLAYABLE.high - PLAYABLE.low) * breath;
      if (input.suggested === hole) glow = 0.7 + 0.5 * (0.5 - 0.5 * Math.cos((input.clock / 0.8) * Math.PI * 2));
      if (input.hover === hole) glow = Math.max(glow, 1.1);
    }
  }
  for (const e of input.events) {
    const age = input.at - e.at;
    if (age < 0 || age > FLARE_S) continue;
    const flare = 1.6 * (1 - age / FLARE_S) ** 2;
    if (cup < HOLES && (e.kind === 'landed' || e.kind === 'relay') && e.hole === cup) glow = Math.max(glow, flare);
    if (cup >= HOLES && e.kind === 'captured' && e.by === cup - HOLES) glow = Math.max(glow, flare);
  }
  return glow;
}
