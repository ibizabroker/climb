import { describe, expect, it } from 'vitest';
import { CANOPY_HEIGHT, CANOPY_RESTS, PROVING_CANOPY } from './canopy';

/** Rows counted up from the floor. */
const rows = [...PROVING_CANOPY.rows].reverse();
/** Every ledge bottom to top, by the row it sits in and its first and last tile, every run of tiles in a row. */
const ledges = rows.flatMap((row, y) =>
  y === 0 ? [] : [...row.slice(1, -1).matchAll(/#+/g)].map((run) => ({ y, x0: run.index + 1, x1: run.index + run[0].length })),
);
const tops = ledges.map(({ y }) => y + 1);
type Ledge = (typeof ledges)[number];
/**
 * The columns a hop from `a` to `b` takes off from: the near edges of each and the gap between, or where they overlap,
 * the columns of `a` out from under `b`.
 */
const takeOff = (a: Ledge, b: Ledge): [number, number] => {
  if (a.x1 < b.x0) return [a.x1, b.x0];
  if (b.x1 < a.x0) return [b.x1, a.x0];
  if (a.x0 < b.x0 && a.x1 <= b.x1) return [a.x0, b.x0 - 1];
  if (a.x1 > b.x1 && a.x0 >= b.x0) return [b.x1 + 1, a.x1];
  return [a.x0, a.x1];
};
/** A ledge other than the landing within 4 tiles over the hop's take-off, which cuts a full jump short. */
const roofOver = (a: Ledge, b: Ledge, all: readonly Ledge[]): Ledge | undefined => {
  const [from, to] = takeOff(a, b);
  return all.find((c) => c !== a && c !== b && c.y > a.y && c.y <= a.y + 1 + 4 && c.x0 <= to && c.x1 >= from);
};
const hops = ledges.slice(1).map((b, k) => [ledges[k], b] as [Ledge, Ledge]);

describe('proving-canopy', () => {
  it('climbs from the floor to the gate with no rise over 4 tiles, under a full jump\'s 4.17', () => {
    const climb = [1, ...tops];
    climb.slice(1).forEach((top, k) => expect(top - (climb[k] ?? 0), `the ledge with its top at ${top}`).toBeLessThanOrEqual(4));
    expect(rows[tops.at(-1) ?? 0]?.includes('C')).toBe(true);
    expect(tops.at(-1)).toBeLessThan(CANOPY_HEIGHT);
  });

  it('crosses no more than 3 open tiles between one ledge and the next, and rises no more than 3 where it crosses 3', () => {
    for (const [a, b] of hops) {
      const open = Math.max(b.x0 - a.x1, a.x0 - b.x1) - 1;
      expect(open, `the hop onto row ${b.y}`).toBeLessThanOrEqual(b.y - a.y > 3 ? 2 : 3);
    }
  });

  it('finds the roof over a hop\'s take-off where the ledges overlap, so a jump from under the landing still counts', () => {
    const a = { y: 3, x0: 7, x1: 10 };
    const b = { y: 5, x0: 9, x1: 12 };
    const c = { y: 6, x0: 2, x1: 8 };
    expect(roofOver(a, b, [a, b, c])).toBe(c);
  });

  it('roofs no hop within 4 tiles over its take-off but the climb onto a rest\'s beside step, measured fair as it bonks off the rest\'s long ledge', () => {
    for (const [a, b] of hops) {
      const rest = CANOPY_RESTS.find((feet) => b.y === feet - 3);
      const allowed = rest ? [undefined, { y: rest - 1, x0: 3, x1: 13 }] : [undefined];
      expect(allowed, `the hop from row ${a.y} to row ${b.y}`).toContainEqual(roofOver(a, b, ledges));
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
