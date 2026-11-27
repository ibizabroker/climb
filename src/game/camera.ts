import { STEP_SECONDS } from '../sim/types';
import type { Player } from '../sim/types';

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

/**
 * One step of the follow camera. The dead zone is a band around the view centre
 * where the player moves freely. Past it the target trails the player, rising
 * ahead of a climb, and the camera eases toward the target.
 */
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

/** Sky shown above the top row, so a player standing there is not cut off. */
export const TOP_MARGIN = 3;

export function cameraView(visibleHeight: number, levelHeight: number): CameraView {
  return {
    visibleHeight,
    minY: visibleHeight / 2,
    maxY: Math.max(visibleHeight / 2, levelHeight + TOP_MARGIN - visibleHeight / 2),
  };
}
