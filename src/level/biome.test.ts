import { describe, expect, it } from 'vitest';
import { parseBiome } from './biome';
import type { Chunk } from './chunk';

function chunk(id: string, rows: string[]): Chunk {
  return { id, width: rows[0]!.length, rows };
}

const TEN = (id: string, top: string, spawn: boolean): Chunk =>
  chunk(id, [top, ...Array.from({ length: 7 }, () => '#..#'), spawn ? '#S.#' : '#..#', '####']);

describe('parseBiome', () => {
  it('stacks two 10-tile chunks into sections at 0, 10, and 20', () => {
    const level = parseBiome([TEN('a', '#..#', true), TEN('b', '#..#', false)]);
    expect(level.height).toBe(20);
    expect(level.entities.sections).toEqual([
      { id: 'a', bottom: 0, top: 10 },
      { id: 'b', bottom: 10, top: 20 },
    ]);
  });

  it('offsets every entity in the second chunk by the first chunk height', () => {
    const level = parseBiome([TEN('a', '#..#', true), TEN('b', '#L*#', false)]);
    expect(level.entities.lanterns).toEqual([{ id: 'b:0', index: 0, base: { x: 1.5, y: 19 }, dormant: false }]);
    expect(level.entities.seeds).toEqual([{ id: 'b:0', index: 0, pos: { x: 2.5, y: 19.5 } }]);
    expect(level.solids).toContainEqual({ left: 0, bottom: 10, right: 4, top: 11 });
  });

  it('offsets winds and sparks in the second chunk by the first chunk height', () => {
    const level = parseBiome([TEN('a', '#..#', true), TEN('b', '#>k#', false)]);
    expect(level.entities.winds).toEqual([{ rect: { left: 1, bottom: 19, right: 2, top: 20 }, side: 1 }]);
    expect(level.entities.sparks).toEqual([{ id: 'b:0', index: 0, pos: { x: 2.5, y: 19.5 } }]);
  });

  it('numbers entities bottom to top across chunks', () => {
    const level = parseBiome([TEN('a', '#L.#', true), TEN('b', '#.L#', false)]);
    expect(level.entities.lanterns.map((l) => [l.id, l.index])).toEqual([['a:0', 0], ['b:0', 1]]);
  });

  it('takes the spawn from the first chunk only', () => {
    expect(parseBiome([TEN('a', '#..#', true)]).spawn).toEqual({ x: 1.5, y: 1 });
    expect(() => parseBiome([TEN('a', '#..#', true), TEN('b', '#..#', true)])).toThrow(/chunk b, row 8, column 1: a spawn outside the first chunk/);
    expect(() => parseBiome([TEN('a', '#..#', false)])).toThrow(/chunk a: no spawn/);
  });

  it('takes entry powers from the first chunk only, and none when it names none', () => {
    const entry = { dash: true, glide: false, sling: false };
    expect(parseBiome([{ ...TEN('a', '#..#', true), entry }, TEN('b', '#..#', false)]).entry).toBe(entry);
    expect(parseBiome([TEN('a', '#..#', true)]).entry).toEqual({ dash: false, glide: false, sling: false });
    expect(() => parseBiome([TEN('a', '#..#', true), { ...TEN('b', '#..#', false), entry }])).toThrow(/chunk b: entry powers outside the first chunk, a/);
  });

  it('rejects chunks of different widths', () => {
    expect(() => parseBiome([TEN('a', '#..#', true), chunk('b', ['#...#'])])).toThrow(/chunk b: 5 wide, expected 4/);
  });
});
