import { describe, expect, it } from 'vitest';
import { parseChunk } from './chunk';

function parse(rows: string[]) {
  return parseChunk({ id: 't', width: rows[0]?.length ?? 0, rows });
}

describe('parseChunk', () => {
  it('rejects a row of the wrong width', () => {
    expect(() => parseChunk({ id: 't', width: 4, rows: ['....', '...', '#S##'] })).toThrow(/row 1/);
  });

  it('rejects a chunk with no spawn', () => {
    expect(() => parse(['....', '####'])).toThrow(/no spawn/);
  });

  it('rejects a chunk with two spawns', () => {
    expect(() => parse(['S..S', '####'])).toThrow(/more than one spawn/);
  });

  it('rejects an unknown tile', () => {
    expect(() => parse(['S.x.', '####'])).toThrow(/unknown tile/);
  });

  it('puts the spawn at the bottom centre of the S tile with y up', () => {
    const level = parse(['....', '.S..', '####']);
    expect(level.spawn).toEqual({ x: 1.5, y: 1 });
    expect(level.height).toBe(3);
  });

  it('covers exactly the # tiles, with no overlap', () => {
    const rows = [
      '#......#',
      '#..##..#',
      '#..##S.#',
      '#.####.#',
      '########',
    ];
    const level = parse(rows);
    const height = rows.length;
    const covered = new Map<string, number>();
    for (const r of level.solids) {
      for (let y = r.bottom; y < r.top; y++) {
        for (let x = r.left; x < r.right; x++) {
          const key = `${x},${y}`;
          covered.set(key, (covered.get(key) ?? 0) + 1);
        }
      }
    }
    const expected = new Set<string>();
    rows.forEach((row, index) => {
      [...row].forEach((tile, x) => {
        if (tile === '#') expected.add(`${x},${height - 1 - index}`);
      });
    });
    expect(new Set(covered.keys())).toEqual(expected);
    expect([...covered.values()].every((n) => n === 1)).toBe(true);
  });

  it('merges a solid block into one rectangle', () => {
    const level = parse(['S...', '####', '####']);
    expect(level.solids).toEqual([{ left: 0, bottom: 0, right: 4, top: 2 }]);
  });
});
