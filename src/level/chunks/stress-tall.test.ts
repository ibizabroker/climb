import { describe, expect, it } from 'vitest';
import { parseChunk } from '../chunk';
import { STRESS_TALL, STRESS_TALL_COPIES, STRESS_TALL_COPY_HEIGHT } from './stress-tall';
import { TEST_TOWER } from './test-tower';

describe('STRESS_TALL', () => {
  const tall = parseChunk(STRESS_TALL);
  const tower = parseChunk(TEST_TOWER);
  const solidAt = (solids: typeof tall.solids, x: number, y: number) =>
    solids.some((s) => s.left <= x && x < s.right && s.bottom <= y && y < s.top);

  it('is 750 tiles tall with the tower spawn', () => {
    expect(tall.height).toBe(750);
    expect(tall.spawn).toEqual(tower.spawn);
  });

  it('repeats every tile of the tower in each copy', () => {
    for (let copy = 0; copy < STRESS_TALL_COPIES; copy++) {
      for (let y = 0; y < tower.height; y++) {
        for (let x = 0; x < TEST_TOWER.width; x++) {
          const offset = copy * STRESS_TALL_COPY_HEIGHT;
          expect(solidAt(tall.solids, x + 0.5, y + offset + 0.5)).toBe(solidAt(tower.solids, x + 0.5, y + 0.5));
        }
      }
    }
  });
});
