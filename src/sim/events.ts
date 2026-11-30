import type { EntityIndex, PotionKind, Power } from '../level/entities';
import { contactsAt } from './collide';
import { PLAYER_BODY } from './player';
import type { RunState } from './run-types';
import type { DeathCause, Player } from './types';
import type { World } from './world';

export type RunEvent =
  | { readonly kind: 'jumped' }
  | { readonly kind: 'wallJumped' }
  | { readonly kind: 'landed'; /** Downward tiles per second on contact. */ readonly speed: number }
  | { readonly kind: 'wallSlideStarted' }
  | { readonly kind: 'wallSlideEnded' }
  | { readonly kind: 'dashed' }
  | { readonly kind: 'died'; readonly cause: DeathCause }
  | { readonly kind: 'respawned' }
  | { readonly kind: 'lanternLit'; readonly lantern: EntityIndex<'lantern'> }
  | { readonly kind: 'potionTaken'; readonly potion: PotionKind }
  | { readonly kind: 'potionEnding' }
  | { readonly kind: 'potionEnded' }
  | { readonly kind: 'crumbleStarted'; readonly crumbler: EntityIndex<'crumbler'> }
  | { readonly kind: 'crumbled'; readonly crumbler: EntityIndex<'crumbler'> }
  | { readonly kind: 'restored'; readonly crumbler: EntityIndex<'crumbler'> }
  | { readonly kind: 'powerUnlocked'; readonly power: Power }
  | { readonly kind: 'seedTaken'; readonly seed: EntityIndex<'seed'> }
  | { readonly kind: 'sectionEntered'; /** The section's id. */ readonly section: string }
  | { readonly kind: 'biomeFinished'; /** The run's `step` at the finish. */ readonly steps: number };

/**
 * A buffered jump fires on the step that lands, so the mode goes from air to air and only the floor under
 * the launch shows the landing. A coyote jump leaves from the air and has no floor under it.
 */
function landed(before: Player, after: Player, world: World): boolean {
  if (before.mode.kind !== 'airborne' && before.mode.kind !== 'wallSlide') return false;
  if (after.mode.kind === 'grounded') return true;
  const jumped = after.mode.kind === 'airborne' && after.mode.steps === 0 && after.mode.origin.via === 'jump';
  return jumped && contactsAt(after.pos, PLAYER_BODY, world.solids).below;
}

function movementEvents(before: Player, after: Player, world: World, events: RunEvent[]): void {
  const was = before.mode;
  const now = after.mode;
  if (was.kind === 'wallSlide' && now.kind !== 'wallSlide') events.push({ kind: 'wallSlideEnded' });
  if (landed(before, after, world)) events.push({ kind: 'landed', speed: Math.max(0, -before.vel.y) });
  if (now.kind === 'airborne' && now.steps === 0) {
    if (now.origin.via === 'jump') events.push({ kind: 'jumped' });
    if (now.origin.via === 'wallJump') events.push({ kind: 'wallJumped' });
  }
  if (was.kind !== 'wallSlide' && now.kind === 'wallSlide') events.push({ kind: 'wallSlideStarted' });
  if (was.kind !== 'dead' && now.kind === 'dead') events.push({ kind: 'died', cause: now.cause });
}

/**
 * What happened in one step: `next` is `prev` after that step in `world`. The simulation never emits events.
 * Audio, render, and tests read this diff. The player's own events come first, in the order they happened,
 * and a player the step did not advance (the same object) has none.
 */
export function runEvents(prev: RunState, next: RunState, world: World): RunEvent[] {
  const events: RunEvent[] = [];
  if (prev.player !== next.player) movementEvents(prev.player, next.player, world, events);
  return events;
}
