import type { Chunk } from '../chunk.js';
import { TEST_TOWER } from './test-tower.js';

export const STRESS_TALL_COPIES = 3;
export const STRESS_TALL_COPY_HEIGHT = TEST_TOWER.rows.length;

/**
 * A 750-tile dev level for the renderer: the test tower stacked three times, the spawn only in the lowest. Each copy
 * starts on the floor of the one below at the same x, so the tower's own replays climb any copy from a spawn moved up
 * by a whole number of copies.
 */
export const STRESS_TALL: Chunk = {
  id: 'stress-tall',
  width: TEST_TOWER.width,
  rows: Array.from({ length: STRESS_TALL_COPIES }, (_, copy) =>
    copy === STRESS_TALL_COPIES - 1 ? TEST_TOWER.rows : TEST_TOWER.rows.map((row) => row.replace('S', '.')),
  ).flat(),
};
