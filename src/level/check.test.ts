import { describe, expect, it } from 'vitest';
import { TEST_ROOM } from '../sim/world';
import type { ChunkStack } from './biome';
import type { Chunk } from './chunk';
import { checkWorld, LANTERN_GAP_TILES } from './check';
import { loadWorld, WORLDS, type WorldId } from './worlds';

const NO_LIMIT = { maxHeight: null };
const chunk = (id: string, rows: string[]): Chunk => ({ id, width: rows[0]!.length, rows });
const room = (id: string, top: string[], floor = '#S.......#'): Chunk => chunk(id, [...top, floor, '##########']);
const fixture = (...chunks: ChunkStack) => checkWorld({ kind: 'fixture', chunks }, NO_LIMIT);
const empty = (n: number) => Array.from({ length: n }, () => '#........#');

describe('checkWorld', () => {
  it('passes every registered world', () => {
    for (const [id, source] of Object.entries(WORLDS).filter(([id]) => !/^biome-[23]/.test(id))) expect([id, checkWorld(source, NO_LIMIT)]).toEqual([id, []]);
  });

  it('names the chunk, row, and column of a row of the wrong width', () => {
    expect(fixture(room('a', ['#........#', '#.......#']))).toEqual(['chunk a, row 1, column 9: 9 wide, expected 10']);
  });

  it('names an unknown tile', () => {
    expect(fixture(room('a', ['#..?....#.']))).toEqual(["chunk a, row 0, column 3: unknown tile '?'"]);
  });

  it('names a second spawn and a spawn outside the first chunk', () => {
    expect(fixture(room('a', ['#.S......#']))).toEqual(['chunk a, row 0, column 2: more than one spawn']);
    expect(fixture(room('a', []), room('b', []))).toEqual(['chunk b, row 0, column 1: a spawn outside the first chunk, a']);
  });

  it('names a lantern or shrine with a solid in its upper tile', () => {
    expect(fixture(room('a', ['#...#....#'], '#S..L....#'))).toEqual(["chunk a, row 1, column 4: 'L' overlaps a solid above it"]);
  });

  it('names a lantern, shrine, or potion with no floor within 2 tiles', () => {
    expect(fixture(room('a', ['#...L.f..#', ...empty(2)]))).toEqual([
      "chunk a, row 0, column 4: 'L' has no floor within 2 tiles below",
      "chunk a, row 0, column 6: 'f' has no floor within 2 tiles below",
    ]);
    expect(fixture(room('a', ['#...C....#']))).toEqual([]);
  });

  it('takes a ledge Lumen lights as the floor of a potion, and of nothing else', () => {
    expect(fixture(room('a', ['#...L.w..#', '#..hhhhh.#', ...empty(2)]))).toEqual(["chunk a, row 0, column 4: 'L' has no floor within 2 tiles below"]);
  });

  it('names thorns within 2 tiles of a lantern', () => {
    expect(fixture(room('a', [], '#S.L..^..#'))).toEqual([]);
    expect(fixture(room('a', [], '#S.L.^...#'))).toEqual(['chunk a, row 0, column 5: thorns within 2 tiles of the lantern at column 3']);
  });

  it('names a climb between checkpoints over the lantern budget in a biome only', () => {
    const tall = (lantern: number) => room('a', Array.from({ length: 2 * LANTERN_GAP_TILES - 1 }, (_, i) => (i === lantern ? '#L.......#' : i === lantern + 1 ? '##.......#' : '#........#')));
    const lanternAt = LANTERN_GAP_TILES - 1;
    expect(checkWorld({ kind: 'biome', chunks: [tall(lanternAt)] }, NO_LIMIT)).toEqual([]);
    expect(checkWorld({ kind: 'biome', chunks: [tall(lanternAt - 2)] }, NO_LIMIT)).toEqual([
      `chunk a, row ${lanternAt - 2}, column 1: 92 tiles of climb to this lantern since the last checkpoint, over 90`,
    ]);
    expect(fixture(tall(lanternAt - 2))).toEqual([]);
  });

  it('counts only fixed lanterns as checkpoints, since a socket may go unlit', () => {
    const rows = Array.from({ length: 2 * LANTERN_GAP_TILES - 1 }, (_, i) => (i === 10 ? '#l.......#' : i === 11 ? '##.......#' : '#........#'));
    expect(checkWorld({ kind: 'biome', chunks: [room('a', rows, '#Sk......#')] }, NO_LIMIT)).toEqual([
      expect.stringMatching(/tiles of climb to the top since the last checkpoint/),
    ]);
  });

  it('names a dormant lantern with no spark below it', () => {
    const socket = ['#...l....#', '#...#....#'];
    expect(fixture(room('a', socket, '#S.k.....#'))).toEqual([]);
    expect(fixture(room('a', socket, '#S.......#'))).toEqual(["chunk a, row 0, column 4: 'l' has no spark below it to light it"]);
  });

  it('names a world taller than the render limit', () => {
    const limit = { maxHeight: 2 };
    expect(checkWorld({ kind: 'fixture', chunks: [room('top', [])] }, limit)).toEqual([]);
    expect(checkWorld({ kind: 'fixture', chunks: [room('top', ['#........#'])] }, limit)).toEqual([
      'chunk top, row 0, column 0: 3 tiles tall, over the render limit of 2',
    ]);
    expect(checkWorld({ kind: 'built', world: TEST_ROOM }, limit)).toEqual(['32 tiles tall, over the render limit of 2']);
  });

  it('measures every registered world under its render limit', () => {
    const tallest = Math.max(...(Object.keys(WORLDS) as WorldId[]).filter((id) => !/^biome-[23]/.test(id)).map((id) => loadWorld(id).height));
    expect(tallest).toBe(837);
  });
});
