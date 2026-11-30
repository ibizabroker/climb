import { describe, expect, it } from 'vitest';
import { parseChunk } from './chunk';

function parse(rows: string[]) {
  return parseChunk({ id: 't', width: rows[0]?.length ?? 0, rows });
}

describe('parseChunk', () => {
  it('rejects a row of the wrong width', () => {
    expect(() => parseChunk({ id: 't', width: 4, rows: ['....', '...', '#S##'] })).toThrow(/row 1/);
  });

  it('rejects a chunk with two spawns', () => {
    expect(() => parse(['S..S', '####'])).toThrow(/more than one spawn/);
  });

  it('rejects an unknown tile', () => {
    expect(() => parse(['S.x.', '####'])).toThrow(/chunk t, row 0, column 2: unknown tile 'x'/);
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

  it('reads a chunk without a spawn as one with a null spawn', () => {
    expect(parse(['....', '####']).spawn).toBeNull();
  });

  it('merges thorns into rectangles exactly like solids', () => {
    const rows = ['.^^..', '.^^.^', '#####'];
    const { solids, drafts } = parse(rows);
    const asSolids = parse(rows.map((row) => row.replaceAll('#', '.').replaceAll('^', '#')));
    expect(drafts.hazards.map((h) => h.rect)).toEqual(asSolids.solids);
    expect(drafts.hazards.every((h) => h.kind === 'thorns')).toBe(true);
    expect(solids).toEqual([{ left: 0, bottom: 0, right: 5, top: 1 }]);
  });

  it('makes each horizontal run of = one crumbler and never merges two rows', () => {
    const { drafts, solids } = parse(['===.=', '===..', '#####']);
    expect(drafts.crumblers.map((c) => c.rect)).toEqual([
      { left: 0, bottom: 2, right: 3, top: 3 },
      { left: 4, bottom: 2, right: 5, top: 3 },
      { left: 0, bottom: 1, right: 3, top: 2 },
    ]);
    expect(solids).toHaveLength(1);
  });

  it('makes each horizontal run of h one hidden platform', () => {
    expect(parse(['.hhh.', '#####']).drafts.hidden).toEqual([{ rect: { left: 1, bottom: 1, right: 4, top: 2 } }]);
  });

  it('stands lanterns and shrines on the bottom of their tile', () => {
    const { drafts } = parse(['..C.', 'L.D.', '####']);
    expect(drafts.lanterns).toEqual([{ id: 't:0', base: { x: 0.5, y: 1 } }]);
    expect(drafts.shrines).toEqual([
      { kind: 'power', power: 'dash', base: { x: 2.5, y: 1 } },
      { kind: 'crown', base: { x: 2.5, y: 2 } },
    ]);
  });

  it('floats each potion and seed at the centre of its tile', () => {
    const { drafts } = parse(['fewu*', '#####']);
    expect(drafts.potions.map((p) => [p.kind, p.pos])).toEqual([
      ['feather', { x: 0.5, y: 1.5 }],
      ['ember', { x: 1.5, y: 1.5 }],
      ['wisp', { x: 2.5, y: 1.5 }],
      ['lumen', { x: 3.5, y: 1.5 }],
    ]);
    expect(drafts.seeds).toEqual([{ id: 't:0', pos: { x: 4.5, y: 1.5 } }]);
  });

  it('numbers lanterns bottom up, so editing a row above them keeps their ids', () => {
    const before = parse(['....', '.L..', 'L...', '####']).drafts.lanterns;
    const after = parse(['..##', '#.#.', '.L..', 'L...', '####']).drafts.lanterns;
    expect(after.map((l) => l.id)).toEqual(['t:0', 't:1']);
    expect(after).toEqual(before);
  });
});
