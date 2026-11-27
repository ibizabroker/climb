import { COLUMN_MAX_HEIGHT } from '../render/layout';
import { skyAboveTop, TALLEST_SKY_TILES } from '../sim/feel';
import type { Tuning } from '../sim/tuning';
import { STEP_SECONDS, type Player } from '../sim/types';

export interface CameraState {
  /** Height in tiles of the view's centre. */
  readonly y: number;
}

export interface CameraView {
  readonly visibleHeight: number;
  readonly minY: number;
  readonly maxY: number;
}

export const DEAD_ZONE_FRACTION = 0.15;
export const LOOK_AHEAD_FRACTION = 0.12;
export const LOOK_AHEAD_SECONDS = 0.15;
export const EASE_RATE = 8;

export function followCamera(prev: CameraState, player: Player, view: CameraView): CameraState {
  const half = view.visibleHeight / 2;
  const deadZone = view.visibleHeight * DEAD_ZONE_FRACTION;
  const lookAhead =
    player.vel.y > 0
      ? Math.min(view.visibleHeight * LOOK_AHEAD_FRACTION, player.vel.y * LOOK_AHEAD_SECONDS)
      : 0;

  const feet = player.pos.y;
  let target = prev.y;
  if (feet + lookAhead > prev.y + deadZone) target = feet + lookAhead - deadZone;
  else if (feet < prev.y - deadZone) target = feet + deadZone;

  const eased = prev.y + (target - prev.y) * (1 - Math.exp(-EASE_RATE * STEP_SECONDS));
  const keepInView = Math.min(feet + half * 0.9, Math.max(feet - half * 0.9, eased));
  return { y: Math.min(view.maxY, Math.max(view.minY, keepInView)) };
}

export function cameraView(visibleHeight: number, levelHeight: number, tuning: Tuning): CameraView {
  return {
    visibleHeight,
    minY: visibleHeight / 2,
    maxY: Math.max(visibleHeight / 2, levelHeight + skyAboveTop(tuning) - visibleHeight / 2),
  };
}

/** How tall to draw the column so no view, at any screen height or in-range tuning, reaches its top. */
export function columnDrawHeight(levelHeight: number): number {
  return Math.max(COLUMN_MAX_HEIGHT, levelHeight + TALLEST_SKY_TILES);
}
