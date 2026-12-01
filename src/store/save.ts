import { POWERS, type Lantern } from '../level/entities';
import { NO_POWERS, type Powers, type RunMode, type RunStart, type RunState } from '../sim/run-types';
import type { RunEvent } from '../sim/events';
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

/** The save a run leaves, or null for a hardcore run and a normal run that has lit no lantern. */
export function saveOf(run: RunState, world: World, worldId: string, offset: number): Save | null {
  if (run.mode !== 'normal' || run.checkpoint === null) return null;
  const lantern = world.entities.lanterns[run.checkpoint];
  if (!lantern) return null;
  const takenSeeds = world.entities.seeds.filter((seed) => run.taken[seed.index]);
  return {
    version: 1,
    world: worldId,
    lanternId: lantern.id,
    y: lantern.base.y,
    powers: run.powers,
    taken: takenSeeds.map((seed) => seed.id),
    takenAt: takenSeeds.map((seed) => [seed.pos.x, seed.pos.y] as const),
    steps: offset + run.step,
  };
}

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

/**
 * Reads a stored save. Null when nothing usable is stored, the save is for another world, or no lantern
 * of this world stands where it did, so the title offers no Continue. A lantern whose id now names another
 * height falls back to the highest one at or below its saved height, and a seed that is gone or moved is dropped.
 */
export function parseSave(raw: string | null, world: World, worldId: string): Resume | null {
  const stored = parseJson(raw);
  if (!isRecord(stored) || stored['version'] !== 1 || stored['world'] !== worldId) return null;
  const lantern = lanternFor(world.entities.lanterns, stored['lanternId'], stored['y']);
  const steps = stored['steps'];
  if (!lantern || typeof steps !== 'number' || !Number.isSafeInteger(steps) || steps < 0) return null;
  const saved = isRecord(stored['powers']) ? stored['powers'] : {};
  const powers: Powers = { ...NO_POWERS, ...Object.fromEntries(POWERS.map((power) => [power, saved[power] === true])) };
  const ids = Array.isArray(stored['taken']) ? stored['taken'] : [];
  const at = Array.isArray(stored['takenAt']) ? stored['takenAt'] : null;
  const taken = world.entities.seeds
    .filter((seed) => {
      const slot = ids.indexOf(seed.id);
      if (slot < 0) return false;
      const pos: unknown = at?.[slot];
      return at === null || (Array.isArray(pos) && pos[0] === seed.pos.x && pos[1] === seed.pos.y);
    })
    .map((seed) => seed.index);
  return { start: { mode: 'normal', checkpoint: lantern.index, powers, taken }, steps };
}

/** A lit lantern, a seed, or a power changes what a save holds. */
export const changesSave = (events: readonly RunEvent[]): boolean =>
  events.some((event) => event.kind === 'lanternLit' || event.kind === 'seedTaken' || event.kind === 'powerUnlocked');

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
