import type { Wind } from '../level/entities.js';
import { moveAcross } from './collide.js';
import { PLAYER_BODY } from './player.js';
import type { SystemStep } from './run-types.js';
import { activeWorld } from './solids.js';
import { STEP_SECONDS, type Side, type Vec2 } from './types.js';

/** Tiles per second that a zone of wind moves an airborne body the way it blows. */
export const WIND_DRIFT = 5;

/** The side of the first zone that holds the body's centre, or null. A zone holds its left and bottom edges, not its right and top. */
export function windAt(pos: Vec2, winds: readonly Wind[]): Side | null {
  const x = pos.x;
  const y = pos.y + PLAYER_BODY.height / 2;
  for (const { rect, side } of winds) {
    if (rect.left <= x && x < rect.right && rect.bottom <= y && y < rect.top) return side;
  }
  return null;
}

/**
 * Moves an airborne body whose centre is inside a zone of `world.entities.winds` by `side * WIND_DRIFT * dt`, against
 * the solids that stand this step, crumblers and hidden platforms included. The velocity is left alone, so the drift
 * stops the step the body leaves the zone. A grounded, wall-sliding or dashing body stays where it is, so the dash
 * answers a headwind. A body that left a wall counts the drift in its origin, so the wall-jump grace reaches as far
 * in wind as in still air.
 */
export const stepWind: SystemStep = (run, { world }) => {
  const { player } = run;
  if (player.mode.kind !== 'airborne') return run;
  const side = windAt(player.pos, world.entities.winds);
  if (side === null) return run;
  const { mode } = player;
  const pos = moveAcross(player.pos, PLAYER_BODY, side * WIND_DRIFT * STEP_SECONDS, activeWorld(run, world).solids);
  if (mode.origin.via !== 'wall') return { ...run, player: { ...player, pos } };
  const blown = (mode.origin.blown ?? 0) - mode.origin.from * (pos.x - player.pos.x);
  return { ...run, player: { ...player, pos, mode: { ...mode, origin: { ...mode.origin, blown } } } };
};
