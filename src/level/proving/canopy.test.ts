import { describe, expect, it } from 'vitest';
import { CANOPY_HEIGHT, CANOPY_RESTS, PROVING_CANOPY } from './canopy';

/** Rows counted up from the floor. */
const rows = [...PROVING_CANOPY.rows].reverse();
/** Every ledge bottom to top, one to a row, by the row it sits in and its first and last tile. */
const ledges = rows.flatMap((row, y) => {
  const run = /#+/.exec(row.slice(1, -1));
  return y > 0 && run ? [{ y, x0: run.index + 1, x1: run.index + run[0].length }] : [];
});
const tops = ledges.map(({ y }) => y + 1);
type Ledge = (typeof ledges)[number];
/** The columns a hop from `a` to `b` crosses: their shared columns, or the near edges of each and the gap between. */
const span = (a: Ledge, b: Ledge): [number, number] =>
  a.x1 < b.x0 ? [a.x1, b.x0] : b.x1 < a.x0 ? [b.x1, a.x0] : [Math.max(a.x0, b.x0), Math.min(a.x1, b.x1)];
const hops = ledges.slice(1).map((b, k) => [ledges[k], b] as [Ledge, Ledge]);

describe('proving-canopy', () => {
  it('climbs from the floor to the gate with no rise over 4 tiles, under a full jump\'s 4.17', () => {
    const climb = [1, ...tops];
    climb.slice(1).forEach((top, k) => expect(top - (climb[k] ?? 0), `the ledge with its top at ${top}`).toBeLessThanOrEqual(4));
    expect(rows[tops.at(-1) ?? 0]?.includes('C')).toBe(true);
    expect(tops.at(-1)).toBeLessThan(CANOPY_HEIGHT);
  });

  it('crosses no more than 3 open tiles between one ledge and the next', () => {
    for (const [a, b] of hops) expect(Math.max(b.x0 - a.x1, a.x0 - b.x1) - 1, `the hop onto row ${b.y}`).toBeLessThanOrEqual(3);
  });

  it('has no ledge within 4 tiles over a hop\'s take-off, from its near edge to the landing, so no jump is cut short', () => {
    for (const [a, b] of hops) {
      const [from, to] = span(a, b);
      const roof = ledges.find((c) => c !== b && c.y > a.y && c.y <= a.y + 1 + 4 && c.x0 <= to && c.x1 >= from);
      expect(roof?.y, `the hop from row ${a.y} to row ${b.y}`).toBeUndefined();
    }
  });

  it('rests on a ledge at every lantern, with a seed no step crowds', () => {
    for (const feet of CANOPY_RESTS) {
      expect(tops).toContain(feet);
      expect(rows[feet + 3]?.[15]).toBe('*');
      for (const y of [feet + 2, feet + 3, feet + 4]) expect(rows[y]?.slice(14, 17), `row ${y}`).not.toContain('#');
    }
  });
});
