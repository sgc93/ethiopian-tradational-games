import type { Speed } from '../state/settings';
import type { Vec3 } from './layout';

/**
 * What the sowing hand is doing right now, for a theme that shows the hand (the machine theme's
 * arm). The playback writes it as the move plays; whoever draws the hand reads it every frame.
 */
export interface HandCue {
  /** The stones the hand holds, by id, in the order they will be sown; empty when it holds none. */
  held: number[];
  /** Where the hand should be when it holds nothing: the cup it is about to empty or has just sown into. Null when it may rest. */
  reach: Vec3 | null;
}

export const IDLE_HAND: HandCue = { held: [], reach: null };

/**
 * How long, in milliseconds, a move waits before its first pickup when a hand is shown, so the
 * hand can travel from its rest to the cup. Nothing at skip speed.
 */
export const HAND_LEAD_MS: Record<Speed, number> = { normal: 450, fast: 170, skip: 0 };

/** How long the hand stays over the last cup it sowed into before going back to rest. */
export const HAND_LINGER_MS: Record<Speed, number> = { normal: 350, fast: 120, skip: 0 };
