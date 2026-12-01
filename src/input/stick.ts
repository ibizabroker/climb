import type { Button } from './intents';

/** Of the radius. A held direction lets go once the knob comes back inside this. */
export const STICK_RELEASE_RATIO = 0.3;
/** Of the radius. A direction starts only once the knob is past this, so full run speed is this far from the base centre. */
export const STICK_ENGAGE_RATIO = 0.5;
/** CSS px floors, so a small touch-size setting keeps the same slack for a resting thumb. */
export const STICK_RELEASE_MIN_PX = 10;
export const STICK_ENGAGE_MIN_PX = 18;

export type StickDirection = Extract<Button, 'left' | 'right'> | null;

export function stickEngageDistance(radius: number): number {
  return Math.max(STICK_ENGAGE_RATIO * radius, STICK_ENGAGE_MIN_PX);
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
