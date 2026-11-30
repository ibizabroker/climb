export interface Ascent {
  /**
   * Takes the player's height after a step and the section that step entered, if any, and says whether the section
   * chimes. Only the first entry into a section in a run chimes, and only at a new high, so falls, respawns and hops
   * on a seam stay quiet.
   */
  reach(height: number, section: string | null): boolean;
  /** Starts a new run. */
  reset(): void;
}

export function createAscent(): Ascent {
  let highest = -Infinity;
  const chimed = new Set<string>();
  return {
    reach(height, section) {
      const rising = height > highest;
      highest = Math.max(highest, height);
      if (section === null || !rising || chimed.has(section)) return false;
      chimed.add(section);
      return true;
    },
    reset() {
      highest = -Infinity;
      chimed.clear();
    },
  };
}
