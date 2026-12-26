/**
 * How the board's wood is graded from its photograph: browner and less orange than the
 * photograph's light. The wood's shader applies it to the body; the head build
 * (`scripts/build-heads.ts`) grades the head's own colour to match.
 */
export const WOOD_TINT: readonly [number, number, number] = [0.86, 0.75, 0.65];
export const WOOD_SATURATION = 0.94;
