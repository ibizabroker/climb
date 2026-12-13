import { POWERS, type EntityIndex, type EntityKind, type PotionKind, type Power } from '../level/entities.js';
import { spawnPlayer } from './player.js';
import { msToSteps, type Tuning } from './tuning.js';
import { NO_SPARKS, type SparkCount } from './sparks.js';
import type { InputFrame, Player, Side, Vec2 } from './types.js';
import type { World } from './world.js';

/** One state per entity of kind `K`, in the order of the world's list. Read it with `stateAt` and change it with `withStateAt`. */
export type PerEntity<K extends EntityKind, T> = readonly T[] & { readonly __per: K };

export function perEntity<K extends EntityKind, E extends { readonly index: EntityIndex<K> }, T>(
  entities: readonly E[],
  initial: (entity: E) => T,
): PerEntity<K, T> {
  return branded(entities.map(initial));
}

function branded<K extends EntityKind, T>(states: readonly T[]): PerEntity<K, T> {
  return states as PerEntity<K, T>;
}

export function stateAt<K extends EntityKind, T>(states: PerEntity<K, T>, index: EntityIndex<K>): T {
  const state = states[index];
  if (state === undefined) throw new RangeError(`no state at index ${index}: the index is from another world`);
  return state;
}

/** Returns `states` itself when the entry already holds `state`, so an unchanged list keeps its identity from step to step. */
export function withStateAt<K extends EntityKind, T>(
  states: PerEntity<K, T>,
  index: EntityIndex<K>,
  state: T,
): PerEntity<K, T> {
  if (Object.is(stateAt(states, index), state)) return states;
  const copy = [...states];
  copy[index] = state;
  return branded(copy);
}

export type RunMode = 'normal' | 'gamer';

export type Powers = Readonly<Record<Power, boolean>>;
export const NO_POWERS: Powers = { dash: false, glide: false };

/** Every power that either holds. Returns `powers` itself when `more` adds none. */
export function withPowers(powers: Powers, more: Powers): Powers {
  if (POWERS.every((power) => powers[power] || !more[power])) return powers;
  return Object.fromEntries(POWERS.map((power) => [power, powers[power] || more[power]])) as Record<Power, boolean>;
}

/** `steps` is whole steps since the phase began, 0 on the step that began it. */
export type RunPhase =
  | { readonly kind: 'playing' }
  /** The player is dead and the screen fades out. The cause is on the player's `dead` mode. */
  | { readonly kind: 'dying'; readonly steps: number }
  /** The player is back at the respawn point and the screen fades in. */
  | { readonly kind: 'arriving'; readonly steps: number };

export type CrumblerState =
  | { readonly kind: 'standing' }
  | { readonly kind: 'shaking'; readonly steps: number }
  /** Not solid. */
  | { readonly kind: 'gone'; readonly steps: number };

export type PotionSpotState =
  | { readonly kind: 'ready' }
  /** Its potion is the active one. */
  | { readonly kind: 'taken' }
  /** Its potion has ended. `steps` counts from the end. */
  | { readonly kind: 'returning'; readonly steps: number };

export interface DashState {
  readonly charges: number;
  /** Steps until the next dash may start. */
  readonly cooldown: number;
}

export const DASH_CHARGES = 1;

export interface ActivePotion {
  readonly kind: PotionKind;
  readonly stepsLeft: number;
}

/** A potion with this many steps left, or fewer, is ending: 1.5 seconds. */
export const POTION_ENDING_STEPS = msToSteps(1500);

export interface Sickness {
  /** Where Umbo was, oldest first. The shadow stands at the first. Empty until his first move. */
  readonly path: readonly Vec2[];
  /** Each hidden platform the shadow has touched: a dashed ledge is then solid, and cracked rock gone, until a death. */
  readonly woken: PerEntity<'hidden', boolean>;
}

interface RunCommon {
  /** Steps since the run started. The gamer timer and the best times read it. */
  readonly step: number;
  readonly player: Player;
  /** The side of the last sideways input or wall jump. A dash with no direction held goes this way. */
  readonly facing: Side;
  readonly phase: RunPhase;
  readonly taken: PerEntity<'seed', boolean>;
  readonly potionSpots: PerEntity<'potionSpot', PotionSpotState>;
  readonly crumblers: PerEntity<'crumbler', CrumblerState>;
  /** Each hidden platform Umbo stood on while it was solid. It stays solid until Umbo leaves it, so Lumen ending never drops Umbo. */
  readonly held: PerEntity<'hidden', boolean>;
  readonly powers: Powers;
  readonly dash: DashState;
  readonly potion: ActivePotion | null;
  /** The value of `step` when the player reached the gate or the crown, or null. */
  readonly finishedAt: number | null;
  /** Present in a sick world, from every start. */
  readonly sick?: Sickness;
}

/** A gamer run has no lit lanterns and no checkpoint, so only a normal run has the fields. */
type RunProgress =
  | {
      readonly mode: 'normal';
      /** The lantern a death respawns at, or null for the level spawn. It is always lit. */
      readonly checkpoint: EntityIndex<'lantern'> | null;
      readonly lit: PerEntity<'lantern', boolean>;
      readonly sparks: SparkCount;
      readonly sparkTaken: PerEntity<'spark', boolean>;
    }
  | { readonly mode: 'gamer' };

/** Everything the run step reads and writes besides the world, the tuning, and the input. */
export type RunState = RunCommon & RunProgress;
export type NormalRun = Extract<RunState, { readonly mode: 'normal' }>;

/**
 * Where a run begins. A replay and a save each hold one. Every run also holds its world's entry powers. A gamer run
 * always begins at the level spawn with nothing else.
 */
export type RunStart =
  | {
      readonly mode: 'normal';
      /** The lantern to start at, lit, or null for the level spawn. */
      readonly checkpoint: EntityIndex<'lantern'> | null;
      readonly powers: Powers;
      readonly taken: readonly EntityIndex<'seed'>[];
      /** Sparks carried at the start. Absent reads as 0, so a replay or save from before sparks reads unchanged. */
      readonly sparks?: SparkCount;
      /** Sparks already taken. Absent reads as none. */
      readonly sparkTaken?: readonly EntityIndex<'spark'>[];
      /** Sockets already kindled, which start lit. Absent reads as none. */
      readonly kindled?: readonly EntityIndex<'lantern'>[];
      /**
       * Where the feet start when `checkpoint` is null, in place of the level spawn. Only a replay recorded
       * before runs existed sets it. A death still returns to the level spawn.
       */
      readonly spawn?: Vec2;
    }
  | { readonly mode: 'gamer' };

export const NEW_CLIMB = { mode: 'normal', checkpoint: null, powers: NO_POWERS, taken: [] } satisfies RunStart;
export const GAMER_START: RunStart = { mode: 'gamer' };

const READY: PotionSpotState = { kind: 'ready' };
const STANDING: CrumblerState = { kind: 'standing' };

export function startRun(world: World, start: Extract<RunStart, { readonly mode: 'normal' }>): NormalRun;
export function startRun(world: World, start: RunStart): RunState;
export function startRun(world: World, start: RunStart): RunState {
  const { lanterns, seeds, potions, crumblers, hidden } = world.entities;
  const normal = start.mode === 'normal' ? start : null;
  const checkpoint = normal?.checkpoint ?? null;
  const at = checkpoint === null ? null : lanterns[checkpoint];
  if (at === undefined) throw new RangeError('the checkpoint is from another world');
  const held: PerEntity<'hidden', boolean> = perEntity(hidden, () => false);
  const common: RunCommon = {
    step: 0,
    player: spawnPlayer({ ...world, spawn: at?.base ?? normal?.spawn ?? world.spawn }),
    facing: 1,
    phase: { kind: 'playing' },
    taken: perEntity(seeds, (seed) => normal?.taken.includes(seed.index) ?? false),
    potionSpots: perEntity(potions, () => READY),
    crumblers: perEntity(crumblers, () => STANDING),
    held,
    powers: withPowers(normal?.powers ?? NO_POWERS, world.entry),
    dash: { charges: DASH_CHARGES, cooldown: 0 },
    potion: null,
    finishedAt: null,
    ...(world.sick && { sick: { path: [], woken: held } }),
  };
  if (!normal) return { ...common, mode: 'gamer' };
  return {
    ...common,
    mode: 'normal',
    checkpoint,
    lit: perEntity(lanterns, (lantern) => lantern === at || (normal.kindled?.includes(lantern.index) ?? false)),
    sparks: normal.sparks ?? NO_SPARKS,
    sparkTaken: perEntity(world.entities.sparks, (spark) => normal.sparkTaken?.includes(spark.index) ?? false),
  };
}

/** What one step reads besides the run it advances. */
export interface StepContext {
  /** The run as the step began. A system that sweeps the player's path reads where the player was. */
  readonly before: RunState;
  readonly input: InputFrame;
  readonly world: World;
  /** The tuning after the active potion's changes. */
  readonly tuning: Tuning;
}

/** One system's part of a step. `run` is the step so far, and a system that changes nothing returns it as is. */
export type SystemStep = (run: RunState, step: StepContext) => RunState;
