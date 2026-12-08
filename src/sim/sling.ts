import type { Star } from '../level/entities';
import { contactsAt, isStopped } from './collide';
import { PLAYER_BODY } from './player';
import type { RunState } from './run-types';
import { activeWorld } from './solids';
import type { Vec2 } from './types';
import type { World } from './world';

/** The farthest a star's centre may be from the body's centre, in tiles. */
export const SLING_REACH = 3.5;

/** Whether `stepDash` would let a press on the next step dash. It refills a touching body and counts the cooldown down before it looks. */
function dashReady({ phase, player: { mode }, powers, dash }: RunState): boolean {
  if (phase.kind === 'dying' || mode.kind === 'dead' || mode.kind === 'dash') return false;
  const charged = dash.charges > 0 || mode.kind === 'grounded' || mode.kind === 'wallSlide';
  return powers.dash && charged && dash.cooldown <= 1;
}

/** The unit vector a sling flies along: from the centre of a body whose feet are at `pos` through the star. */
export function slingAim(pos: Vec2, star: Star): Vec2 {
  const x = star.at.x - pos.x;
  const y = star.at.y - (pos.y + PLAYER_BODY.height / 2);
  const distance = Math.hypot(x, y);
  return { x: x / distance, y: y / distance };
}

/**
 * The star a dash press on the step that begins in `run` would sling to: the nearest in reach, or null when the press
 * would not sling. A sling is a dash, so it needs both powers. A star exactly at the body's centre gives no aim and is
 * skipped. A sling stops at the first solid it meets, so a body that already rests against a floor, a wall or a
 * ceiling does not sling into it: the press is then a plain dash, whatever other star is in reach.
 */
export function slingStar(run: RunState, world: World): Star | null {
  if (!run.powers.sling || !dashReady(run)) return null;
  const { pos } = run.player;
  const { x, y } = pos;
  let nearest: Star | null = null;
  let least = Infinity;
  for (const star of world.entities.stars) {
    const distance = Math.hypot(star.at.x - x, star.at.y - (y + PLAYER_BODY.height / 2));
    if (distance > 0 && distance <= SLING_REACH && distance < least) {
      nearest = star;
      least = distance;
    }
  }
  if (nearest === null) return null;
  // The step's shared list is read here and not kept, so the drawing may call this too.
  const contacts = contactsAt(pos, PLAYER_BODY, activeWorld(run, world).solids);
  return isStopped(contacts, slingAim(pos, nearest)) ? null : nearest;
}
