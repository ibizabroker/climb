import { COLUMN_MAX_HEIGHT } from '../render/layout';
import { SKY_MARGIN_TILES, skyAboveTop } from '../sim/feel';
import { PLAYER_BODY } from '../sim/player';
import type { Tuning } from '../sim/tuning';
import { STEP_SECONDS, type Player } from '../sim/types';
import { CEILING_TILES, SKY_TILES } from '../sim/world';

export interface CameraState {
  /** Height in tiles of the view's centre. */
  readonly y: number;
}

export interface CameraView {
  readonly visibleHeight: number;
  readonly minY: number;
  /** Highest centre the camera eases to: the top row plus one jump and a wall jump of sky. */
  readonly restMaxY: number;
  /** Highest centre at all, with the ceiling at the top of the view. Above `restMaxY` the camera only keeps the body in view. */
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
  const resting = Math.min(view.restMaxY, Math.max(view.minY, keepInView));
  const showHead = feet + PLAYER_BODY.height + SKY_MARGIN_TILES - half;
  return { y: Math.min(view.maxY, Math.max(resting, showHead)) };
}

export function cameraView(visibleHeight: number, levelHeight: number, tuning: Tuning): CameraView {
  const half = visibleHeight / 2;
  const maxY = Math.max(half, levelHeight + SKY_TILES + CEILING_TILES - half);
  return {
    visibleHeight,
    minY: half,
    restMaxY: Math.min(maxY, Math.max(half, levelHeight + skyAboveTop(tuning) - half)),
    maxY,
  };
}

export function columnDrawHeight(levelHeight: number): number {
  return Math.max(COLUMN_MAX_HEIGHT, levelHeight + SKY_TILES + CEILING_TILES);
}
