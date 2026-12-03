import type { Chunk } from '../chunk';

const WIDTH = 18;
/** Under Biome 1's 837, the tallest world the level check has measured, and 96 tiles into Biome 2's top band. */
export const CANOPY_HEIGHT = 830;
/** Feet heights of the lantern ledges, two or three to a Biome 2 band, each a resting view clear of every handover. */
export const CANOPY_RESTS = [100, 200, 300, 400, 560, 680, 770, 815] as const;

const OPEN = `#${'.'.repeat(WIDTH - 2)}#`;
const put = (row: string, x: number, tiles: string): string => row.slice(0, x) + tiles + row.slice(x + tiles.length);

const POTIONS = ['f', 'e', 'w', 'u'] as const;
const STEP_SLOTS = [2, 7, 12, 7] as const;

/**
 * A dev column for Biome 2's colours, tall enough to reach all four bands and with nothing to solve. Steps zigzag up it, and
 * each rest is a long ledge with a lantern, a thorn bed, a potion and a seed, so every fixed colour in the game can be
 * judged against the band behind it. `?world=proving-canopy&start=proving-canopy:<n>` rests at lantern `n`: 0 is the
 * floor and 1 to 8 are `CANOPY_RESTS`. The gate stands on the top ledge.
 */
function canopyRows(): string[] {
  const rows = Array.from({ length: CANOPY_HEIGHT }, (_, y) => (y % 3 === 0 ? put(OPEN, STEP_SLOTS[(y / 3) % 4] ?? 2, '####') : OPEN));
  rows[0] = '#'.repeat(WIDTH);
  rows[1] = put(put(OPEN, 2, 'S'), 7, 'L');
  CANOPY_RESTS.forEach((feet, k) => {
    for (let y = feet - 3; y <= feet + 4; y++) rows[y] = OPEN;
    rows[feet - 1] = put(OPEN, 3, '###########');
    rows[feet] = put(put(OPEN, 6, 'L'), 11, '^^^');
    rows[feet + 1] = put(OPEN, 9, POTIONS[k % POTIONS.length] ?? 'f');
    rows[feet + 3] = put(OPEN, 15, '*');
  });
  rows[CANOPY_HEIGHT - 6] = put(OPEN, 5, '########');
  rows[CANOPY_HEIGHT - 5] = put(OPEN, 9, 'C');
  for (let y = CANOPY_HEIGHT - 4; y < CANOPY_HEIGHT; y++) rows[y] = OPEN;
  return rows.reverse();
}

export const PROVING_CANOPY: Chunk = { id: 'proving-canopy', width: WIDTH, rows: canopyRows() };
