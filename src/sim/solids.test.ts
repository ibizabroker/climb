import { describe, expect, it } from 'vitest';
import { NEW_CLIMB, startRun, withStateAt } from './run-types';
import { activeWorld } from './solids';
import { PIT, TOWER } from './testkit';

const crumbler = PIT.entities.crumblers[0]!;
const hidden = PIT.entities.hidden[0]!;
const run = startRun(PIT, NEW_CLIMB);

describe('activeWorld', () => {
  it('lists the static solids first, then each crumbler that has not fallen', () => {
    expect(activeWorld(run, PIT).solids).toEqual([...PIT.solids, crumbler.rect]);
    const gone = withStateAt(run.crumblers, crumbler.index, { kind: 'gone', steps: 0 });
    expect(activeWorld({ ...run, crumblers: gone }, PIT).solids).toEqual(PIT.solids);
  });

  it('adds the hidden platforms under Lumen and drops them after', () => {
    const lumen = { ...run, potion: { kind: 'lumen' as const, stepsLeft: 1 } };
    expect(activeWorld(lumen, PIT).solids).toEqual([...PIT.solids, crumbler.rect, hidden.rect]);
    expect(activeWorld(run, PIT).solids).toEqual([...PIT.solids, crumbler.rect]);
  });

  it('leaves the world\'s own list alone, and is the world itself when nothing in it can change', () => {
    activeWorld(run, PIT);
    expect(PIT.solids).toHaveLength(2);
    expect(activeWorld(startRun(TOWER, NEW_CLIMB), TOWER)).toBe(TOWER);
  });
});
