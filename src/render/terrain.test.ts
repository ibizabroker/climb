import { describe, expect, it } from 'vitest';
import { parseChunk } from '../level/chunk';
import { TEST_TOWER } from '../level/chunks/test-tower';
import type { Rect } from '../sim/types';
import { COLUMN_WIDTH } from './layout';
import { bakeField, type Field } from './terrain';

const TEXELS = 4;
const REACH = 1.5;

const tower = parseChunk(TEST_TOWER);
const inside = (solids: readonly Rect[], x: number, y: number): boolean =>
  x < 0 || x > COLUMN_WIDTH || y < 0 || solids.some((s) => x > s.left && x < s.right && y > s.bottom && y < s.top);

/** The field's byte at a texel, worked out the slow way: the distance from its centre to the nearest texel centre of the other kind, less half a texel. */
function slowByte(solids: readonly Rect[], field: Field, i: number, j: number): number {
  const radius = REACH * TEXELS;
  const x = field.left + (i + 0.5) / TEXELS;
  const y = field.bottom + (j + 0.5) / TEXELS;
  const here = inside(solids, x, y);
  let nearest = radius + 0.5;
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      if (inside(solids, x + dx / TEXELS, y + dy / TEXELS) !== here) nearest = Math.min(nearest, Math.hypot(dx, dy) - 0.5);
    }
  }
  const tiles = Math.min(REACH, nearest / TEXELS) * (here ? -1 : 1);
  return Math.round((tiles / REACH) * 127.5 + 127.5);
}

const row = (field: Field, y: number): Uint8Array => {
  const j = (y - field.bottom) * TEXELS;
  return field.data.subarray(j * field.width, (j + 1) * field.width);
};

describe('bakeField', () => {
  it('holds the distance to the nearest solid edge at every texel of a stretch of the tower', () => {
    const field = bakeField(tower.solids, -2, 100, (COLUMN_WIDTH + 4) * TEXELS, 40 * TEXELS);
    const wrong = [];
    for (let j = 0; j < field.height; j++) {
      for (let i = 0; i < field.width; i++) {
        if (field.data[j * field.width + i] !== slowByte(tower.solids, field, i, j)) wrong.push([i, j]);
      }
    }
    expect(wrong).toEqual([]);
  });

  it('gives a texel the same value in any window that holds it', () => {
    const whole = bakeField(tower.solids, -2, 100, (COLUMN_WIDTH + 4) * TEXELS, 40 * TEXELS);
    const part = bakeField(tower.solids, 3, 110.25, 20, 30);
    for (let j = 0; j < part.height; j++) {
      const y = part.bottom + j / TEXELS;
      expect(row(part, y)).toEqual(row(whole, y).subarray((3 + 2) * TEXELS, (3 + 2) * TEXELS + 20));
    }
  });
});
