/**
 * The iris shutter over a store. Each leaf is a wedge that closes to the centre and swings about
 * a pin on the rim; swung by an angle a, the straight edges of the leaves bound a polygon whose
 * inscribed circle has radius R·sin(a). So the opening is set by one number.
 */
export const LEAVES = 9;

/** The swing of the leaves, in radians, for an opening of `open` (0 shut, 1 the whole cup). */
export function leafSwing(open: number): number {
  return Math.asin(Math.min(1, Math.max(0, open)));
}

/** The radius of the clear opening, as a share of the cup's, for a swing. */
export function clearRadius(swing: number): number {
  return Math.sin(swing);
}

/** How open a store's shutter rests: enough to glimpse the stones inside. */
export const REST_OPEN = 0.3;
/** Fully open, with a little of the leaves left showing at the rim. */
export const FULL_OPEN = 0.96;

/**
 * How open the shutter should be, from what is going on around it: wide while a capture is on its
 * way in or a stone is passing through or standing above the leaves, otherwise at rest.
 */
export function shutterTarget(sinceCapture: number, stoneAtLeaves: boolean, showing: boolean): number {
  if (showing || stoneAtLeaves) return FULL_OPEN;
  if (sinceCapture >= 0 && sinceCapture < 1.5) return FULL_OPEN;
  return REST_OPEN;
}
