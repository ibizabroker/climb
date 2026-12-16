import { SIM_VERSION, scoreSteps, type BiomeSplits, type Claim } from '../../src/standings/contract.js';
import { sortKeyOf } from './rank.js';

/**
 * The fewest steps a real run spends in each biome, which a claim below is refused as `malformed`. Half of the steps
 * the clear route in `scripts/replays/biome-{1,2,3}-clear.json` takes (about 1:42, 2:10 and 3:17), so a fast real
 * player is never blocked. The owner may tune them: the admin script's `check` is what proves a time.
 */
export const BIOME_FLOORS: BiomeSplits = [12324, 15631, 23688];

/**
 * Seeds in the whole climb, the most collectibles a run can hold. `seedsInClimb()` counts them from the worlds, which
 * cost too much to load in a Function, so a test keeps this equal to it.
 */
export const SEEDS_IN_CLIMB = 21;

/** The rules versions whose recordings the admin script can replay. */
const KNOWN_SIMS: readonly number[] = [SIM_VERSION];

/**
 * Whether a claim is one the game could have made. Reads the claim only, never the recording: a lie within these
 * bounds goes on the board and is the admin script's to find.
 */
export function isPlausible(claim: Claim): boolean {
  const { splits, deaths, collectibles } = claim;
  if (!KNOWN_SIMS.includes(claim.sim)) return false;
  if (!splits.every((steps, biome) => Number.isSafeInteger(steps) && steps >= BIOME_FLOORS[biome]!)) return false;
  if (!Number.isSafeInteger(deaths) || deaths < 0 || !Number.isSafeInteger(collectibles) || collectibles < 0 || collectibles > SEEDS_IN_CLIMB) return false;
  return Number.isSafeInteger(scoreSteps(claim)) && sortKeyOf(claim) !== null;
}
