import { describe, expect, it } from 'vitest';
import { CANOPY_HEIGHT, CANOPY_RESTS, PROVING_CANOPY } from './canopy';

/** Rows counted up from the floor. */
const rows = [...PROVING_CANOPY.rows].reverse();
/** The top of every ledge, bottom to top: one ledge to a row, so the climb goes from each to the next. */
const tops = rows.flatMap((row, y) => (y > 0 && row.slice(1, -1).includes('#') ? [y + 1] : []));

describe('proving-canopy', () => {
  it('climbs from the floor to the gate with no rise over 4 tiles, under a full jump\'s 4.17', () => {
    const climb = [1, ...tops];
    climb.slice(1).forEach((top, k) => expect(top - (climb[k] ?? 0), `the ledge with its top at ${top}`).toBeLessThanOrEqual(4));
    expect(rows[tops.at(-1) ?? 0]?.includes('C')).toBe(true);
    expect(tops.at(-1)).toBeLessThan(CANOPY_HEIGHT);
  });

  it('rests on a ledge at every lantern, with a seed no step crowds', () => {
    for (const feet of CANOPY_RESTS) {
      expect(tops).toContain(feet);
      expect(rows[feet + 3]?.[15]).toBe('*');
      for (const y of [feet + 2, feet + 3, feet + 4]) expect(rows[y]?.slice(14, 17), `row ${y}`).not.toContain('#');
    }
  });
});
