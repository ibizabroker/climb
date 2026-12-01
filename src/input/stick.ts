import type { Button } from './intents';

/** Of the radius. A held direction lets go once the knob comes back inside this. */
export const STICK_RELEASE_RATIO = 0.3;
/** Of the radius. A direction starts only once the knob is past this, so full run speed is this far from the base centre. */
export const STICK_ENGAGE_RATIO = 0.5;
/** CSS px floors, so a small touch-size setting keeps the same slack for a resting thumb. */
export const STICK_RELEASE_MIN_PX = 10;
export const STICK_ENGAGE_MIN_PX = 18;
/**
 * CSS px ceiling on the engage distance. The default stick radius is 43 to 46 px on the target phones
 * (engage 21.5 to 23), so the cap leaves them alone and stops the 1.5x touch size from asking for a 34 px push.
 */
export const STICK_ENGAGE_MAX_PX = 24;
/** Past the engage distance, so a thumb pushed to the screen edge still crosses it. */
const STICK_EDGE_MARGIN_PX = 2;

export type StickDirection = Extract<Button, 'left' | 'right'> | null;

export function stickEngageDistance(radius: number): number {
  return Math.min(Math.max(STICK_ENGAGE_RATIO * radius, STICK_ENGAGE_MIN_PX), STICK_ENGAGE_MAX_PX);
}

export function stickReleaseDistance(radius: number): number {
  return Math.min(Math.max(STICK_RELEASE_RATIO * radius, STICK_RELEASE_MIN_PX), stickEngageDistance(radius) - 1);
}

/**
 * Maps the knob's horizontal offset from the base centre to a digital direction, with hysteresis:
 * starting needs the engage distance, keeping needs only the release distance, and flipping to the
 * other side needs the engage distance there, so drift near the centre never flips it.
 */
export function stickDirection(dx: number, radius: number, held: StickDirection = null): StickDirection {
  const engage = stickEngageDistance(radius);
  if (dx > engage) return 'right';
  if (dx < -engage) return 'left';
  const release = stickReleaseDistance(radius);
  if (held === 'right' && dx > release) return 'right';
  if (held === 'left' && dx < -release) return 'left';
  return null;
}

export function clampKnobOffset(dx: number, radius: number): number {
  return Math.max(-radius, Math.min(radius, dx));
}

/** Keeps the whole base inside the stick region, so a touch near the edge still has room to drag both ways. */
export function baseCentreX(touchX: number, regionLeft: number, regionRight: number, radius: number): number {
  const lo = regionLeft + radius;
  const hi = regionRight - radius;
  if (lo > hi) return (regionLeft + regionRight) / 2;
  return Math.max(lo, Math.min(hi, touchX));
}

/**
 * Where drags are measured from. A thumb landing within the engage distance of the screen's left edge
 * gets its origin moved right, so a full engage push to the left still fits on screen.
 */
export function stickOriginX(touchX: number, radius: number): number {
  return Math.max(touchX, stickEngageDistance(radius) + STICK_EDGE_MARGIN_PX);
}
