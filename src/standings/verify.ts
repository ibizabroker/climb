import type { RunChain, Verdict } from './contract';

/** A replay in progress, so a server can let other requests in between slices of it. */
export interface Verification {
  /** Replays up to `steps` more steps. Null while the chain has steps left, and the verdict from then on. */
  readonly advance: (steps: number) => Verdict | null;
}

/**
 * Replays a chain in the biomes as they are built, under `DEFAULT_TUNING`, from New Climb at the bottom of Biome 1.
 * It reads the chain's mode, its links and its frames and nothing else, and keeps no step but the last. The same
 * chain gives the same verdict in Node and in every browser.
 */
export function verifyRun(chain: RunChain): Verification {
  void chain;
  throw new Error('not implemented');
}

/** The whole replay in one call. */
export function verdictOf(chain: RunChain): Verdict {
  const verification = verifyRun(chain);
  for (;;) {
    const verdict = verification.advance(Infinity);
    if (verdict) return verdict;
  }
}
