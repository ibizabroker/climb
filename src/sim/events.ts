import { POWERS, sectionAt, type EntityIndex, type EntityKind, type PotionKind, type Power } from '../level/entities.js';
import { touchedAt } from './collide.js';
import { PLAYER_BODY } from './player.js';
import { POTION_ENDING_STEPS, stateAt, type PerEntity, type RunState } from './run-types.js';
import { activeWorldCopy } from './solids.js';
import type { DeathCause, Player } from './types.js';
import type { World } from './world.js';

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
  /** A dormant lantern lit, which spent a spark. Its `lanternLit` comes just before. */
  | { readonly kind: 'lanternKindled'; readonly lantern: EntityIndex<'lantern'> }
  | { readonly kind: 'sparkTaken'; readonly spark: EntityIndex<'spark'> }
  | { readonly kind: 'potionTaken'; readonly potion: PotionKind }
  | { readonly kind: 'potionEnding' }
  | { readonly kind: 'potionEnded' }
  | { readonly kind: 'crumbleStarted'; readonly crumbler: EntityIndex<'crumbler'> }
  | { readonly kind: 'crumbled'; readonly crumbler: EntityIndex<'crumbler'> }
  | { readonly kind: 'restored'; readonly crumbler: EntityIndex<'crumbler'> }
  /** The shadow broke a piece of cracked rock. */
  | { readonly kind: 'rockBroke'; readonly rock: EntityIndex<'hidden'> }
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
  return jumped && touchedAt(after, PLAYER_BODY, world.solids).below;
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

function eachChange<K extends EntityKind, E extends { readonly index: EntityIndex<K> }, T>(
  entities: readonly E[],
  before: PerEntity<K, T>,
  after: PerEntity<K, T>,
  visit: (entity: E, was: T, now: T) => void,
): void {
  if (before === after) return;
  for (const entity of entities) {
    const was = stateAt(before, entity.index);
    const now = stateAt(after, entity.index);
    if (was !== now) visit(entity, was, now);
  }
}

function potionAndCrumblerEvents(prev: RunState, next: RunState, world: World, events: RunEvent[]): void {
  const { potions, crumblers } = world.entities;
  // A spot that returns under a player touching its pod goes from returning to taken in one step.
  eachChange(potions, prev.potionSpots, next.potionSpots, (spot, was, now) => {
    if (was.kind !== 'taken' && now.kind === 'taken') events.push({ kind: 'potionTaken', potion: spot.kind });
  });
  if (prev.potion && next.potion) {
    const ending = (stepsLeft: number) => stepsLeft <= POTION_ENDING_STEPS;
    if (!ending(prev.potion.stepsLeft) && ending(next.potion.stepsLeft)) events.push({ kind: 'potionEnding' });
  }
  if (prev.potion && !next.potion) events.push({ kind: 'potionEnded' });
  eachChange(crumblers, prev.crumblers, next.crumblers, ({ index: crumbler }, was, now) => {
    if (was.kind === 'standing' && now.kind === 'shaking') events.push({ kind: 'crumbleStarted', crumbler });
    if (was.kind !== 'gone' && now.kind === 'gone') events.push({ kind: 'crumbled', crumbler });
    if (was.kind === 'gone' && now.kind === 'standing') events.push({ kind: 'restored', crumbler });
  });
}

/** `respawned` stands for everything a respawn resets, so a reset crumbler or potion reports nothing under the fade. */
function worldEvents(prev: RunState, next: RunState, world: World, respawned: boolean, events: RunEvent[]): void {
  const { lanterns, seeds, sections } = world.entities;
  if (prev.mode === 'normal' && next.mode === 'normal') {
    eachChange(lanterns, prev.lit, next.lit, ({ index, dormant }, _, lit) => {
      if (lit) events.push({ kind: 'lanternLit', lantern: index });
      if (lit && dormant) events.push({ kind: 'lanternKindled', lantern: index });
    });
    eachChange(world.entities.sparks, prev.sparkTaken, next.sparkTaken, ({ index }, _, taken) => {
      if (taken) events.push({ kind: 'sparkTaken', spark: index });
    });
  }
  if (!respawned) potionAndCrumblerEvents(prev, next, world, events);
  if (prev.sick && next.sick) {
    eachChange(world.entities.hidden, prev.sick.woken, next.sick.woken, ({ index, cracked }, _, woken) => {
      if (cracked && woken) events.push({ kind: 'rockBroke', rock: index });
    });
  }
  for (const power of POWERS) {
    if (!prev.powers[power] && next.powers[power]) events.push({ kind: 'powerUnlocked', power });
  }
  eachChange(seeds, prev.taken, next.taken, ({ index }, _, taken) => {
    if (taken) events.push({ kind: 'seedTaken', seed: index });
  });
  const section = sectionAt(sections, next.player.pos.y);
  if (section && section !== sectionAt(sections, prev.player.pos.y)) {
    events.push({ kind: 'sectionEntered', section: section.id });
  }
  if (prev.finishedAt === null && next.finishedAt !== null) {
    events.push({ kind: 'biomeFinished', steps: next.finishedAt });
  }
}

/**
 * What happened in one step: `next` is `prev` after that step in `world`. The simulation never emits events.
 * Audio, render, and tests read this diff. The player's own events come first, in the order they happened,
 * and a player the step did not advance (the same object) has none.
 */
export function runEvents(prev: RunState, next: RunState, world: World): RunEvent[] {
  const events: RunEvent[] = [];
  // The solids as the step began, because the player moved against those. A copy: the step may still hold the shared list.
  if (prev.player !== next.player) movementEvents(prev.player, next.player, activeWorldCopy(prev, world), events);
  // A dash sets the cooldown and nothing else raises it. Charges can't show a dash on the step a landing refills it.
  if (next.dash.cooldown > prev.dash.cooldown) events.push({ kind: 'dashed' });
  const respawned = prev.phase.kind === 'dying' && next.phase.kind !== 'dying';
  if (respawned) events.push({ kind: 'respawned' });
  worldEvents(prev, next, world, respawned, events);
  return events;
}
