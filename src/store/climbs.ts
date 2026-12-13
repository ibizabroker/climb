import { DEFAULT_WORLD, WORLD_ABOVE, type WorldId } from '../level/worlds.js';
import type { RunMode } from '../sim/run-types.js';

export const CLIMBS_STORAGE_KEY = 'climb.climbs.v1';

/** Steps spent in each biome of one climb, deaths included, but for Biome 1 in Gamer, where a death begins the climb again. A climb finishes a biome once, at its gate or its crown. */
export type Splits = Readonly<Partial<Record<WorldId, number>>>;

/** One climb from the bottom of Biome 1 to the crown, as a scorecard needs it. */
export interface FinishedClimb {
  readonly mode: RunMode;
  readonly splits: Splits;
  /** The splits' sum. */
  readonly steps: number;
  /** When it finished, in ISO 8601. */
  readonly at: string;
  /** Absent on a climb stored before the Global Standings. */
  readonly deaths?: number;
  /** Seeds held at each biome's finish, summed. Absent as `deaths` is. */
  readonly collectibles?: number;
}

/** The biomes in the order a climb meets them. */
export const LADDER: readonly WorldId[] = ladderFrom(DEFAULT_WORLD);

function ladderFrom(world: WorldId): WorldId[] {
  const above = WORLD_ABOVE[world];
  return above ? [world, ...ladderFrom(above)] : [world];
}

/** Whether a Gamer climb's clock runs on through a death in `world`. In Biome 1 a death begins the climb, and its clock, again. */
export const clockOutlivesDeath = (world: WorldId): boolean => LADDER.indexOf(world) > 0;

export const totalSteps = (splits: Splits): number => Object.values(splits).reduce((sum, steps) => sum + steps, 0);

/** Whether a climb timed every biome, so its total is the whole climb's. */
export const isWhole = (splits: Splits): boolean => LADDER.every((world) => splits[world] !== undefined);

/** A count of steps, deaths or seeds. */
const isSteps = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

/** The splits in stored data. A biome with a bad count is dropped, which leaves the climb short of whole. */
export function parseSplits(value: unknown): Splits {
  if (typeof value !== 'object' || value === null) return {};
  const stored = value as Record<string, unknown>;
  return Object.fromEntries(LADDER.filter((world) => isSteps(stored[world])).map((world) => [world, stored[world]]));
}

export function parseClimbs(raw: string | null): FinishedClimb[] {
  let stored: unknown;
  try {
    stored = JSON.parse(raw ?? 'null');
  } catch {
    return [];
  }
  const climbs = typeof stored === 'object' && stored !== null && 'climbs' in stored ? stored.climbs : null;
  if (!Array.isArray(climbs)) return [];
  return climbs.flatMap((climb: unknown) => {
    if (typeof climb !== 'object' || climb === null) return [];
    const { mode, splits: rawSplits, at, deaths, collectibles } = climb as Partial<Record<keyof FinishedClimb, unknown>>;
    const splits = parseSplits(rawSplits);
    if ((mode !== 'normal' && mode !== 'gamer') || typeof at !== 'string' || !isWhole(splits)) return [];
    const tally = isSteps(deaths) && isSteps(collectibles) ? { deaths, collectibles } : {};
    return [{ mode, splits, steps: totalSteps(splits), at, ...tally }];
  });
}

export const isBestClimb = (climbs: readonly FinishedClimb[], mode: RunMode, steps: number): boolean =>
  climbs.every((climb) => climb.mode !== mode || climb.steps >= steps);

export function loadClimbs(): FinishedClimb[] {
  try {
    return parseClimbs(localStorage.getItem(CLIMBS_STORAGE_KEY));
  } catch {
    return [];
  }
}

/** Adds a finished climb to the stored ones. Returns whether it landed. */
export function recordClimb(climb: FinishedClimb): boolean {
  try {
    localStorage.setItem(CLIMBS_STORAGE_KEY, JSON.stringify({ version: 1, climbs: [...loadClimbs(), climb] }));
    return true;
  } catch {
    return false;
  }
}
