import { describe, expect, it } from 'vitest';
import { entitiesOf, NO_ENTITIES, sectionAt } from './entities';

const RECT = { left: 2, bottom: 5, right: 5, top: 6 };

describe('entitiesOf', () => {
  it('numbers each stateful list by position', () => {
    const entities = entitiesOf({
      lanterns: [{ id: 'a:0', base: { x: 3.5, y: 4 } }, { id: 'a:1', base: { x: 9.5, y: 60 } }],
      crumblers: [{ rect: RECT }, { rect: RECT }, { rect: RECT }],
      potions: [{ kind: 'feather', pos: { x: 4.5, y: 8.5 } }],
      seeds: [{ id: 'a:0', pos: { x: 1.5, y: 2.5 } }],
    });
    expect(entities.lanterns.map((l) => [l.id, l.index])).toEqual([['a:0', 0], ['a:1', 1]]);
    expect(entities.crumblers.map((c) => c.index)).toEqual([0, 1, 2]);
    expect(entities.potions[0]).toEqual({ index: 0, kind: 'feather', pos: { x: 4.5, y: 8.5 } });
    expect(entities.seeds[0]?.index).toBe(0);
  });

  it('leaves every list empty when given nothing', () => {
    for (const list of Object.values(NO_ENTITIES)) expect(list).toEqual([]);
  });

  it('rejects two lanterns or two seeds with one id', () => {
    const twice = [{ id: 'a:0', base: { x: 1, y: 1 } }, { id: 'a:0', base: { x: 2, y: 9 } }];
    expect(() => entitiesOf({ lanterns: twice })).toThrow(/lanterns share the id 'a:0'/);
    const seeds = twice.map(({ id, base }) => ({ id, pos: base }));
    expect(() => entitiesOf({ seeds })).toThrow(/seeds share the id 'a:0'/);
  });
});

describe('sectionAt', () => {
  const floor = { id: 'a-floor', bottom: 0, top: 130 };
  const hollow = { id: 'b-hollow', bottom: 130, top: 270 };

  it('gives the section whose span holds the height, and the upper one on a shared edge', () => {
    expect(sectionAt([floor, hollow], 129.9)).toBe(floor);
    expect(sectionAt([floor, hollow], 130)).toBe(hollow);
  });

  it('clamps below the first section and above the last', () => {
    expect(sectionAt([floor, hollow], -4)).toBe(floor);
    expect(sectionAt([floor, hollow], 400)).toBe(hollow);
  });

  it('gives null in a world without sections', () => {
    expect(sectionAt([], 10)).toBeNull();
  });
});
