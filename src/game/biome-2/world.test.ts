import { describe, expect, it } from 'vitest';
import { BIOME_2 } from '../../level/biome-2';
import { checkWorld, MAX_LEVEL_TILES } from '../../level/check';
import { worldOf } from '../../sim/world';
import { loadWorld, WORLDS } from '../../level/worlds';

const world = loadWorld('biome-2');

const OPEN = '#................#';
/** The bottom four rows of a section, top first: the entry lantern on a right ledge, open on the left. */
const BOTTOM = [OPEN, '#............L...#', '#.........########', OPEN];
/** The top four rows of a section, top first: the last ledge on the left. */
const TOP = [OPEN, '########.........#', OPEN, OPEN];
const SEAMS: Readonly<Record<string, { top: readonly string[]; bottom: readonly string[] }>> = {
  '2a-shore': { top: TOP, bottom: [OPEN, '#............L...#', '#..S......########', '##################'] },
  '2b-sea': { top: TOP, bottom: BOTTOM },
  '2c-vault': { top: TOP, bottom: BOTTOM },
  '2d-gills': { top: TOP, bottom: BOTTOM },
  '2e-ember': { top: ['#..C.............#', ...TOP.slice(1)], bottom: BOTTOM },
};

describe('Biome 2', () => {
  it('starts every run with the dash, however the world is built from its sections', () => {
    expect(world.entry).toEqual({ dash: true, glide: false, sling: false });
    expect(worldOf(...BIOME_2).entry).toEqual(world.entry);
  });

  it("keeps each section's seam rows, so the sections meet whoever authors them", () => {
    const seams = BIOME_2.map((chunk) => [chunk.id, { top: chunk.rows.slice(0, 4), bottom: chunk.rows.slice(-4) }]);
    expect(Object.fromEntries(seams)).toEqual(SEAMS);
  });

  it('opens each section on its entry lantern', () => {
    const entries = world.entities.sections.map((s) => world.entities.lanterns.find((l) => l.id === `${s.id}:0`)?.base);
    expect(entries).toEqual(world.entities.sections.map((s) => ({ x: 13.5, y: s.bottom + 2 })));
  });

  it('passes every layout rule, the render limit on height included', () => {
    expect(checkWorld(WORLDS['biome-2'], { maxHeight: MAX_LEVEL_TILES })).toEqual([]);
  });
});
