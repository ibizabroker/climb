import { describe, expect, it } from 'vitest';
import { bandHeights } from './glsl';

const centres = (height: number) => bandHeights(height).edges.map(({ at }) => at);

describe('bandHeights', () => {
  it('spreads the bands over the column of a level no taller than the test tower', () => {
    expect(centres(250)).toEqual([0.223 * 283, 0.507 * 283, 0.704 * 283]);
    expect(centres(32)).toEqual([0.223 * 65, 0.507 * 65, 0.704 * 65]);
  });

  it('keeps the test tower handovers under the top of a taller level, so the teal floor grows', () => {
    const tower = bandHeights(250);
    for (const height of [700, 750]) {
      const tall = bandHeights(height);
      tall.edges.forEach(({ at, half }, k) => {
        expect(at - (height - 250)).toBeCloseTo(tower.edges[k]?.at ?? NaN, 9);
        expect(half).toBe(tower.edges[k]?.half);
      });
      expect(tall.aurora).toBe(tower.aurora + height - 250);
    }
  });
});
