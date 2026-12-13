import type { Chunk } from '../chunk.js';

const WIDTH = 18;
/** Under Biome 1's 837, the tallest world the level check has measured, and 96 tiles into Biome 2's top band. */
export const CANOPY_HEIGHT = 830;
/** Feet heights of the lantern ledges, one to three to a Biome 2 band, each a resting view clear of every handover. */
export const CANOPY_RESTS = [82, 198, 300, 398, 560, 680, 794, 814] as const;

const OPEN = `#${'.'.repeat(WIDTH - 2)}#`;
const put = (row: string, x: number, tiles: string): string => row.slice(0, x) + tiles + row.slice(x + tiles.length);

const POTIONS = ['f', 'e', 'w', 'u'] as const;
const STEP_SLOTS = [2, 7, 12, 7] as const;
const GATE_LEDGE = CANOPY_HEIGHT - 5;

/** A ledge the climb must stand on: its row, counted up from the floor, and where its tiles start. */
type Ledge = { readonly row: number; readonly x: number; readonly tiles: string };

/** Each rest's ledge, with a step beside its right end to climb onto it and one over its left end to climb off it. */
const restLedges = (feet: number): Ledge[] => [
  { row: feet - 3, x: 14, tiles: '###' },
  { row: feet - 1, x: 3, tiles: '###########' },
  { row: feet + 2, x: 1, tiles: '###' },
];

/**
 * Every ledge bottom to top: the fixed ones, with zigzag steps filling each gap. The zigzag is counted down from the
 * ledge above, so the top step of a gap takes slot 12, under a rest's beside step, and the bottom step takes slot 7,
 * clear of the step over the rest below. The rest's long ledge roofs the top step's left end 3 or 4 tiles up, so a
 * jump from there onto the beside step can bonk its underside; the fairness check measured that hop fair. Every rise
 * is 3 but the top one or two, which are 2 where the gap is not a multiple of 3: a short rise anywhere lower brings a
 * step within 4 tiles over the slot 7 step two below it, which roofs that step's hop. Both ends need an even count of
 * steps, so the rests and the gate sit where each gap takes one: 1 to 3 rows over a multiple of 6.
 */
function ledges(): Ledge[] {
  const fixed = [{ row: 0, x: 0, tiles: '' }, ...CANOPY_RESTS.flatMap(restLedges), { row: GATE_LEDGE, x: 5, tiles: '########' }];
  return fixed.flatMap((ledge, k) => {
    const below = fixed[k - 1];
    if (!below) return [ledge];
    const gap = ledge.row - below.row;
    const fill = Math.ceil(gap / 3) - 1;
    if (fill % 2) throw new Error(`proving-canopy: the gap under row ${ledge.row} takes ${fill} steps; move it a row or two`);
    const steps = Array.from({ length: fill }, (_, i) => ({
      row: below.row + 3 * (i + 1) - (i === fill - 1 && 3 * (fill + 1) - gap === 2 ? 1 : 0),
      x: STEP_SLOTS[(i + 3 + 3 * fill) % 4] ?? 2,
      tiles: '####',
    }));
    return [...steps, ledge];
  });
}

/**
 * A dev column for Biome 2's colours, tall enough to reach all four bands and with nothing to solve. Steps zigzag up it
 * no more than 3 tiles apart, and each rest is a long ledge with a lantern, a thorn bed, a potion and a seed, so every
 * fixed colour in the game can be judged against the band behind it. `?world=proving-canopy&start=proving-canopy:<n>`
 * rests at lantern `n`: 0 is the floor and 1 to 8 are `CANOPY_RESTS`. The gate stands on the top ledge.
 */
function canopyRows(): string[] {
  const rows = Array.from({ length: CANOPY_HEIGHT }, () => OPEN);
  for (const { row, x, tiles } of ledges()) rows[row] = put(OPEN, x, tiles);
  rows[0] = '#'.repeat(WIDTH);
  rows[1] = put(put(OPEN, 2, 'S'), 7, 'L');
  CANOPY_RESTS.forEach((feet, k) => {
    rows[feet] = put(put(OPEN, 6, 'L'), 11, '^^^');
    rows[feet + 1] = put(OPEN, 9, POTIONS[k % POTIONS.length] ?? 'f');
    rows[feet + 3] = put(OPEN, 15, '*');
  });
  rows[GATE_LEDGE + 1] = put(OPEN, 9, 'C');
  return rows.reverse();
}

export const PROVING_CANOPY: Chunk = { id: 'proving-canopy', width: WIDTH, rows: canopyRows() };
