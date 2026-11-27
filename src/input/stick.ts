import type { Button } from './intents';

export const STICK_DEADZONE_RATIO = 0.28;

export type StickDirection = Extract<Button, 'left' | 'right'> | null;

/** Maps the knob's horizontal offset from the base centre to a digital direction. */
export function stickDirection(dx: number, radius: number): StickDirection {
  if (Math.abs(dx) <= STICK_DEADZONE_RATIO * radius) return null;
  return dx < 0 ? 'left' : 'right';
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
