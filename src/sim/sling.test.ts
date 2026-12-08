import { describe, expect, it } from 'vitest';
import { entitiesOf } from '../level/entities';
import { PLAYER_BODY } from './player';
import { NEW_CLIMB, startRun, type RunState } from './run-types';
import { SLING_REACH, slingStar } from './sling';
import { TEST_ROOM, type World } from './world';

const { x, y } = TEST_ROOM.spawn;
/** A star this far from the centre of a body at the spawn. */
const star = (dx: number, dy = 0) => ({ at: { x: x + dx, y: y + PLAYER_BODY.height / 2 + dy } });
const sky = (...stars: ReturnType<typeof star>[]): World => ({ ...TEST_ROOM, entities: entitiesOf({ stars }) });
const standing = startRun(TEST_ROOM, { ...NEW_CLIMB, powers: { dash: true, glide: false, sling: true } });
const falling: RunState = { ...standing, player: { ...standing.player, mode: { kind: 'airborne', origin: { via: 'drop' }, steps: 9, bufferedJump: null, fallFrom: y } } };

describe('slingStar', () => {
  it('finds the nearest star in reach of the body centre', () => {
    const near = star(-1, 2);
    expect(slingStar(falling, sky(star(3), near, star(0, 3)))).toBe(near);
    expect(slingStar(falling, sky(star(0, SLING_REACH - 0.01)))).not.toBeNull();
    expect(slingStar(falling, sky(star(0, SLING_REACH + 0.01)))).toBeNull();
  });

  it('finds one only when a press would dash', () => {
    const finds = (run: RunState) => slingStar(run, sky(star(1))) !== null;
    const spent = { charges: 0, cooldown: 0 };
    expect(finds({ ...falling, powers: { ...falling.powers, sling: false } })).toBe(false);
    expect(finds({ ...falling, dash: spent })).toBe(false);
    expect(finds({ ...standing, dash: spent })).toBe(true);
    expect(finds({ ...standing, dash: { charges: 1, cooldown: 2 } })).toBe(false);
    expect(finds({ ...standing, dash: { charges: 1, cooldown: 1 } })).toBe(true);
  });
});
