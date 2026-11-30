import { PLAYER_BODY } from './player';
import type { SystemStep } from './run-types';
import type { Player, Rect } from './types';

/**
 * Each side of a thorn rectangle that does not kill, in tiles, so a graze that looks safe is safe. A check
 * after the move cannot skip a 1-tile bed: the deadly box is 0.7 tiles deep and the body is 0.75 wide and
 * 0.875 tall, so a step must carry the body over about 1.45 tiles sideways or 1.575 tiles down to clear it.
 * That is far beyond any tuning panel maximum plus a dash.
 */
export const THORN_INSET = 0.15;

function overlapsInset(player: Player, rect: Rect): boolean {
  const { x, y } = player.pos;
  return (
    x + PLAYER_BODY.halfWidth > rect.left + THORN_INSET &&
    x - PLAYER_BODY.halfWidth < rect.right - THORN_INSET &&
    y + PLAYER_BODY.height > rect.bottom + THORN_INSET &&
    y < rect.top - THORN_INSET
  );
}

/** Kills the player whose body overlaps a thorn rectangle shrunk by `THORN_INSET`. Thorns are not solid, so the body is inside when it dies. */
export const stepHazards: SystemStep = (run, { world }) => {
  const hit = world.entities.hazards.some((hazard) => hazard.kind === 'thorns' && overlapsInset(run.player, hazard.rect));
  if (!hit) return run;
  return { ...run, player: { pos: run.player.pos, vel: { x: 0, y: 0 }, mode: { kind: 'dead', cause: 'thorns' } } };
};
