import { POWERS, type EntityIndex, type EntityKind, type Lantern } from '../level/entities';
import { NO_POWERS, type Powers, type RunMode, type RunStart, type RunState } from '../sim/run-types';
import type { RunEvent } from '../sim/events';
import { SPARK_SLOTS, sparkCount } from '../sim/sparks';
import type { Vec2 } from '../sim/types';
import type { World } from '../sim/world';

export const SAVE_STORAGE_KEY = 'climb.save.v1';
export const BEST_STORAGE_KEY = 'climb.best.v1';

/** Where a normal climb resumes. Lantern and seeds are named by id, so a level edit that renumbers them leaves the save alone. */
export interface Save {
  readonly version: 1;
  readonly world: string;
  readonly lanternId: string;
  /** The lantern's base height, for the fallback when an edit renames it. */
  readonly y: number;
  readonly powers: Powers;
  readonly taken: readonly string[];
  /** Where each seed in `taken` stood, in step with it. Absent in older saves, which trust the id. */
  readonly takenAt?: readonly (readonly [number, number])[];
  /** Sparks carried. Absent in saves from before sparks, which read as none. */
  readonly sparks?: number;
  /** Sparks taken and where each stood, as with seeds. Absent reads as none. */
  readonly sparkTaken?: readonly string[];
  readonly sparkTakenAt?: readonly (readonly [number, number])[];
  /** Sockets kindled and where each stands, as with seeds, so Continue finds them lit. Absent reads as none. */
  readonly kindled?: readonly string[];
  readonly kindledAt?: readonly (readonly [number, number])[];
  /** Steps climbed across every session of this climb. */
  readonly steps: number;
}

/** A save read against its world, as a normal run's start. */
export interface Resume {
  readonly start: Extract<RunStart, { readonly mode: 'normal' }>;
  readonly steps: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseJson(raw: string | null): unknown {
  if (raw === null) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/** The save a run leaves, or null for a gamer run and a normal run that has lit no lantern. */
export function saveOf(run: RunState, world: World, worldId: string, offset: number): Save | null {
  if (run.mode !== 'normal' || run.checkpoint === null) return null;
  const lantern = world.entities.lanterns[run.checkpoint];
  if (!lantern) return null;
  const takenSeeds = world.entities.seeds.filter((seed) => run.taken[seed.index]);
  const takenSparks = world.entities.sparks.filter((spark) => run.sparkTaken[spark.index]);
  const kindled = socketsOf(world).filter((socket) => run.lit[socket.index]);
  return {
    version: 1,
    world: worldId,
    lanternId: lantern.id,
    y: lantern.base.y,
    powers: run.powers,
    taken: takenSeeds.map((seed) => seed.id),
    takenAt: takenSeeds.map((seed) => [seed.pos.x, seed.pos.y] as const),
    steps: offset + run.step,
    // A world with no sparks writes no spark fields, so its saves read as they did before sparks.
    ...(world.entities.sparks.length === 0
      ? {}
      : {
          sparks: run.sparks,
          sparkTaken: takenSparks.map((spark) => spark.id),
          sparkTakenAt: takenSparks.map((spark) => [spark.pos.x, spark.pos.y] as const),
        }),
    ...(socketsOf(world).length === 0
      ? {}
      : { kindled: kindled.map((socket) => socket.id), kindledAt: kindled.map((socket) => [socket.pos.x, socket.pos.y] as const) }),
  };
}

/** The world's sockets, each standing at its base. */
const socketsOf = (world: World) =>
  world.entities.lanterns.filter((lantern) => lantern.dormant).map(({ id, index, base }) => ({ id, index, pos: base }));

function lanternFor(lanterns: readonly Lantern[], id: unknown, y: unknown): Lantern | null {
  if (typeof y !== 'number') return null;
  const named = lanterns.find((lantern) => lantern.id === id);
  if (named && named.base.y === y) return named;
  let best: Lantern | null = null;
  for (const lantern of lanterns) {
    if (lantern.base.y <= y && (best === null || lantern.base.y > best.base.y)) best = lantern;
  }
  return best;
}

/** The things a save names in `ids`, each still standing where `at` says. With no `at`, an older save, the id is trusted. */
function takenOf<K extends EntityKind>(
  things: readonly { readonly id: string; readonly index: EntityIndex<K>; readonly pos: Vec2 }[],
  ids: unknown,
  at: unknown,
): EntityIndex<K>[] {
  const named = Array.isArray(ids) ? ids : [];
  const where = Array.isArray(at) ? at : null;
  return things
    .filter((thing) => {
      const slot = named.indexOf(thing.id);
      if (slot < 0) return false;
      const pos: unknown = where?.[slot];
      return where === null || (Array.isArray(pos) && pos[0] === thing.pos.x && pos[1] === thing.pos.y);
    })
    .map((thing) => thing.index);
}

/**
 * Reads a stored save. Null when nothing usable is stored, the save is for another world, or no lantern
 * of this world stands where it did, so the title offers no Continue. A lantern whose id now names another
 * height falls back to the highest one at or below its saved height, and a seed, spark or kindled socket that is gone
 * or moved is dropped. Each kindled socket and each spark carried is a spark taken, as is the checkpoint when it is a socket:
 * the kindled are kept first, then the sparks carried are clamped to the slots and to what is left, so a bad count never stops
 * Continue. A kindled socket above the checkpoint is dropped, so lighting another never moves the checkpoint up.
 */
export function parseSave(raw: string | null, world: World, worldId: string): Resume | null {
  const stored = parseJson(raw);
  if (!isRecord(stored) || stored['version'] !== 1 || stored['world'] !== worldId) return null;
  const lantern = lanternFor(world.entities.lanterns, stored['lanternId'], stored['y']);
  const steps = stored['steps'];
  if (!lantern || typeof steps !== 'number' || !Number.isSafeInteger(steps) || steps < 0) return null;
  const saved = isRecord(stored['powers']) ? stored['powers'] : {};
  const powers: Powers = { ...NO_POWERS, ...Object.fromEntries(POWERS.map((power) => [power, saved[power] === true])) };
  const taken = takenOf(world.entities.seeds, stored['taken'], stored['takenAt']);
  const sparkTaken = takenOf(world.entities.sparks, stored['sparkTaken'], stored['sparkTakenAt']);
  const sockets = socketsOf(world);
  const unspent = sparkTaken.length - (lantern.dormant ? 1 : 0);
  const below = sockets.filter(({ index, pos }) => index !== lantern.index && pos.y <= lantern.base.y);
  const kindled = takenOf(below, stored['kindled'], stored['kindledAt']).slice(0, Math.max(0, unspent));
  const carried = stored['sparks'];
  const most = Math.min(SPARK_SLOTS, unspent - kindled.length);
  const sparks = sparkCount(Number.isSafeInteger(carried) ? Math.max(0, Math.min(most, carried as number)) : 0);
  const start = {
    mode: 'normal',
    checkpoint: lantern.index,
    powers,
    taken,
    ...(world.entities.sparks.length === 0 ? {} : { sparks, sparkTaken }),
    ...(sockets.length === 0 ? {} : { kindled }),
  } as const;
  return { start, steps };
}

/** A lit lantern, a seed, a spark, or a power changes what a save holds. */
export const changesSave = (events: readonly RunEvent[]): boolean =>
  events.some((event) => ['lanternLit', 'seedTaken', 'sparkTaken', 'powerUnlocked'].includes(event.kind));

/** Each storage call returns whether it landed or what it found. A blocked store loses only persistence. */
export function loadSave(world: World, worldId: string): Resume | null {
  try {
    return parseSave(localStorage.getItem(SAVE_STORAGE_KEY), world, worldId);
  } catch {
    return null;
  }
}

export function writeSave(save: Save): boolean {
  try {
    localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(save));
    return true;
  } catch {
    return false;
  }
}

/** A finished climb leaves no save, so the title offers no Continue to it. */
export function clearSave(): boolean {
  try {
    localStorage.removeItem(SAVE_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}

/** Fewest steps of a finished climb, by world and mode. */
export type Bests = Readonly<Record<string, number>>;

const bestKey = (worldId: string, mode: RunMode) => `${worldId}/${mode}`;

export function parseBests(raw: string | null): Bests {
  const stored = parseJson(raw);
  const times = isRecord(stored) && stored['version'] === 1 && isRecord(stored['times']) ? stored['times'] : {};
  const bests: Record<string, number> = {};
  for (const [key, steps] of Object.entries(times)) {
    if (typeof steps === 'number' && Number.isSafeInteger(steps) && steps >= 0) bests[key] = steps;
  }
  return bests;
}

/** Returns `bests` itself when `steps` is no better, so a caller writes only a new record. */
export function withFinish(bests: Bests, worldId: string, mode: RunMode, steps: number): Bests {
  const key = bestKey(worldId, mode);
  const old = bests[key];
  return old !== undefined && old <= steps ? bests : { ...bests, [key]: steps };
}

export const bestSteps = (bests: Bests, worldId: string, mode: RunMode): number | null =>
  bests[bestKey(worldId, mode)] ?? null;

export function loadBests(): Bests {
  try {
    return parseBests(localStorage.getItem(BEST_STORAGE_KEY));
  } catch {
    return {};
  }
}

export function writeBests(bests: Bests): boolean {
  try {
    localStorage.setItem(BEST_STORAGE_KEY, JSON.stringify({ version: 1, times: bests }));
    return true;
  } catch {
    return false;
  }
}

/** Seeds taken over seeds in the world, 0 to 1. A world with no seed is complete at 0. */
export function completion(run: RunState): number {
  return run.taken.length === 0 ? 0 : run.taken.filter(Boolean).length / run.taken.length;
}
