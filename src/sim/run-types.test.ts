import { describe, expect, it } from 'vitest';
import { perEntity, stateAt, withStateAt } from './run-types';
import { GARDEN } from './testkit';

const [low, high] = GARDEN.entities.lanterns.map((lantern) => lantern.index);

describe('per-entity state', () => {
  const lit = perEntity(GARDEN.entities.lanterns, () => false);

  it('changes one entry in a copy and leaves the original alone', () => {
    const next = withStateAt(lit, low!, true);
    expect([stateAt(next, low!), stateAt(next, high!)]).toEqual([true, false]);
    expect(stateAt(lit, low!)).toBe(false);
  });

  it('returns the same list when the entry does not change', () => {
    expect(withStateAt(lit, high!, false)).toBe(lit);
  });

  it('throws on an index from a bigger world', () => {
    expect(() => stateAt(perEntity([], () => false), low!)).toThrow(RangeError);
  });
});
