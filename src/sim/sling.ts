import type { Star } from '../level/entities';
import { PLAYER_BODY } from './player';
import type { RunState } from './run-types';
import type { World } from './world';

/** The farthest a star's centre may be from the body's centre, in tiles. */
export const SLING_REACH = 3.5;

/** Whether `stepDash` would let a press on the next step dash. It refills a touching body and counts the cooldown down before it looks. */
function dashReady({ phase, player: { mode }, powers, dash }: RunState): boolean {
  if (phase.kind === 'dying' || mode.kind === 'dead' || mode.kind === 'dash') return false;
  const charged = dash.charges > 0 || mode.kind === 'grounded' || mode.kind === 'wallSlide';
  return powers.dash && charged && dash.cooldown <= 1;
}

/**
 * The star a dash press on the step that begins in `run` would sling to: the nearest in reach, or null when the press
 * would not sling. A sling is a dash, so it needs both powers. A star exactly at the body's centre gives no aim and is skipped.
 */
export function slingStar(run: RunState, world: World): Star | null {
  if (!run.powers.sling || !dashReady(run)) return null;
  const { x, y } = run.player.pos;
  let nearest: Star | null = null;
  let least = Infinity;
  for (const star of world.entities.stars) {
    const distance = Math.hypot(star.at.x - x, star.at.y - (y + PLAYER_BODY.height / 2));
    if (distance > 0 && distance <= SLING_REACH && distance < least) {
      nearest = star;
      least = distance;
    }
  }
  return nearest;
}
