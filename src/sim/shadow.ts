import type { HiddenPlatform } from '../level/entities.js';
import { overlapsSolid } from './collide.js';
import { LANTERN_REACH } from './lanterns.js';
import { PLAYER_BODY } from './player.js';
import { withStateAt, type RunState, type SystemStep } from './run-types.js';
import { touchesReach } from './triggers.js';
import { msToSteps } from './tuning.js';
import type { Rect, Vec2 } from './types.js';
import type { World } from './world.js';

/** How far behind Umbo the shadow runs, counted only while Umbo moves. It cannot kill until it has started to walk. */
export const SHADOW_DELAY = msToSteps(1200);
/** Each side of the shadow's body that does not kill, in tiles. */
const SHADOW_INSET = 0.1;

export function shadowTouches(shadow: Vec2, { left, right, bottom, top }: Rect): boolean {
  const { halfWidth, height } = PLAYER_BODY;
  return (
    shadow.x + halfWidth - SHADOW_INSET > left &&
    shadow.x - halfWidth + SHADOW_INSET < right &&
    shadow.y + height - SHADOW_INSET > bottom &&
    shadow.y + SHADOW_INSET < top
  );
}

/** How near a side of cracked rock the shadow's body must come to break it, in tiles. Umbo can only stand, slide or bump against rock, never be in it. */
const CRACK_REACH = 0.06;

/** Whether the shadow at `shadow` wakes the dashed ledge, or breaks the cracked rock. */
export function shadowStirs(shadow: Vec2, { rect, cracked }: Pick<HiddenPlatform, 'rect' | 'cracked'>): boolean {
  if (!cracked) return shadowTouches(shadow, rect);
  const by = SHADOW_INSET + CRACK_REACH;
  return shadowTouches(shadow, { left: rect.left - by, right: rect.right + by, bottom: rect.bottom - by, top: rect.top + by });
}

const bodyAt = ({ x, y }: Vec2): Rect => ({ left: x - PLAYER_BODY.halfWidth, right: x + PLAYER_BODY.halfWidth, bottom: y, top: y + PLAYER_BODY.height });

/** Whether Umbo stands in a lantern's light, where the shadow's touch is harmless. */
export const inLight = ({ player }: RunState, world: World): boolean => world.entities.lanterns.some(({ base }) => touchesReach(player, base, LANTERN_REACH));

/**
 * From a sick Umbo's first move the shadow is always there: it walks his own path
 * `SHADOW_DELAY` behind, and nothing puts it out. The path grows only while Umbo moves or is off the floor, so it stands
 * while he stands. It wakes the dashed ledges and breaks the cracked rock it touches, until a death, and kills on touch unless he is in a lantern's light.
 */
export const stepShadow: SystemStep = (run, { before, world }) => {
  const { player } = run;
  if (!run.sick) return run;
  const { path, woken } = run.sick;
  const from = before.player.pos;
  if (player.mode.kind === 'grounded' && player.pos.x === from.x && player.pos.y === from.y) return run;

  const walking = path.length > SHADOW_DELAY;
  const next = path.length === 0 ? [from] : path.slice(walking ? 1 : 0);
  next.push(player.pos);
  const shadow = next[0]!;
  let wakes = woken;
  for (const platform of world.entities.hidden) {
    const { index, rect } = platform;
    if (!wakes[index] && shadowStirs(shadow, platform) && !overlapsSolid(player.pos, PLAYER_BODY, [rect])) wakes = withStateAt(wakes, index, true);
  }
  const after: RunState = { ...run, sick: { path: next, woken: wakes } };
  if (!walking || !shadowTouches(shadow, bodyAt(player.pos)) || inLight(run, world)) return after;
  return { ...after, player: { pos: player.pos, vel: { x: 0, y: 0 }, mode: { kind: 'dead', cause: 'shadow' } } };
};
