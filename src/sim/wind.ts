import type { Wind } from '../level/entities';
import { moveAndCollide } from './collide';
import { PLAYER_BODY } from './player';
import type { SystemStep } from './run-types';
import { activeWorld } from './solids';
import { STEP_SECONDS, type Player, type Side } from './types';

/** Tiles per second that a zone of wind moves an airborne body the way it blows. */
export const WIND_DRIFT = 5;

/** The side of the first zone that holds the body's centre, or null. A zone holds its left and bottom edges, not its right and top. */
export function windAt(player: Player, winds: readonly Wind[]): Side | null {
  const x = player.pos.x;
  const y = player.pos.y + PLAYER_BODY.height / 2;
  for (const { rect, side } of winds) {
    if (rect.left <= x && x < rect.right && rect.bottom <= y && y < rect.top) return side;
  }
  return null;
}

/**
 * Moves an airborne body whose centre is inside a zone of `world.entities.winds` by `side * WIND_DRIFT * dt`, against
 * the solids that stand this step, crumblers and hidden platforms included. The velocity is left alone, so the drift
 * stops the step the body leaves the zone. A grounded, wall-sliding or dashing body stays where it is, so the dash
 * answers a headwind.
 */
export const stepWind: SystemStep = (run, { world }) => {
  const { player } = run;
  if (player.mode.kind !== 'airborne') return run;
  const side = windAt(player, world.entities.winds);
  if (side === null) return run;
  const delta = { x: side * WIND_DRIFT * STEP_SECONDS, y: 0 };
  const { pos } = moveAndCollide(player.pos, PLAYER_BODY, delta, activeWorld(run, world).solids, 0);
  return { ...run, player: { ...player, pos } };
};
