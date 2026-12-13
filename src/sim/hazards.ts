import { PLAYER_BODY } from './player.js';
import type { SystemStep } from './run-types.js';
import type { Hazard } from '../level/entities.js';
import type { Rect, Vec2 } from './types.js';

/**
 * Each side of a thorn rectangle that does not kill, in tiles, so a graze that looks safe is safe. A check
 * after the move cannot skip a 1-tile bed: the deadly box is 0.7 tiles deep and the body is 0.75 wide and
 * 0.875 tall, so a step must carry the body over about 1.45 tiles sideways or 1.575 tiles down to clear it.
 * That is far beyond any tuning panel maximum plus a dash.
 */
export const THORN_INSET = 0.15;

function overlapsInset({ x, y }: Vec2, rect: Rect): boolean {
  return (
    x + PLAYER_BODY.halfWidth > rect.left + THORN_INSET &&
    x - PLAYER_BODY.halfWidth < rect.right - THORN_INSET &&
    y + PLAYER_BODY.height > rect.bottom + THORN_INSET &&
    y < rect.top - THORN_INSET
  );
}

/** Whether a body at `pos` overlaps a thorn rectangle shrunk by `THORN_INSET`. */
export function inThorns(pos: Vec2, hazards: readonly Hazard[]): boolean {
  return hazards.some((hazard) => hazard.kind === 'thorns' && overlapsInset(pos, hazard.rect));
}

/** Kills the player whose body is in thorns. Thorns are not solid, so the body is inside when it dies. */
export const stepHazards: SystemStep = (run, { world }) => {
  if (!inThorns(run.player.pos, world.entities.hazards)) return run;
  return { ...run, player: { pos: run.player.pos, vel: { x: 0, y: 0 }, mode: { kind: 'dead', cause: 'thorns' } } };
};
