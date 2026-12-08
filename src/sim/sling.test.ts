import { describe, expect, it } from 'vitest';
import { entitiesOf } from '../level/entities';
import { dashSteps, PLAYER_BODY } from './player';
import { NEW_CLIMB, startRun, type RunState } from './run-types';
import { SLING_REACH, slingStar } from './sling';
import { PIT, script, simulateRun } from './testkit';
import { DEFAULT_TUNING } from './tuning';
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

const DASH_TILES = (DEFAULT_TUNING.dashSpeed * DEFAULT_TUNING.dashMs) / 1000;
const PRESS = script({ steps: 1, dash: true }, { steps: 40 });
/** The body in the open air of the test room, clear of everything a sling from here reaches unless a test aims at it. */
const AIR = { x: 10, y: 8 };
const inAir = (at = AIR, fallFrom = at.y, world = TEST_ROOM): RunState => ({
  ...startRun(world, { ...NEW_CLIMB, powers: standing.powers }),
  player: { pos: at, vel: { x: 0, y: 0 }, mode: { kind: 'airborne', origin: { via: 'drop' }, steps: 9, bufferedJump: null, fallFrom } },
});
/** A world with one star this far from the centre of a body at `at`. */
const starFrom = (dx: number, dy: number, at = AIR, world = TEST_ROOM): World => ({ ...world, entities: entitiesOf({ stars: [{ at: { x: at.x + dx, y: at.y + PLAYER_BODY.height / 2 + dy } }] }) });
const dashing = (run: RunState) => run.player.mode.kind === 'dash';
/** The run on the step the dash ended. */
const exit = (trace: readonly RunState[]) => trace.find((run) => !dashing(run))!;

describe('a sling', () => {
  it('flies the dash distance from the body centre through the star, and leaves level at run speed along its aim', () => {
    const trace = simulateRun(inAir(), PRESS, starFrom(-1.5, 2));
    const { pos, vel } = exit(trace).player;
    expect(trace.findIndex((run) => !dashing(run))).toBe(dashSteps(DEFAULT_TUNING) - 1);
    expect(pos.x - AIR.x).toBeCloseTo(-0.6 * DASH_TILES, 9);
    expect(pos.y - AIR.y).toBeCloseTo(0.8 * DASH_TILES, 9);
    expect(vel.x).toBeCloseTo(-0.6 * DEFAULT_TUNING.runSpeed, 9);
    expect(vel.y).toBe(0);
  });

  it('faces the way it flies, and keeps its facing when the star is straight overhead', () => {
    const mode = (facing: 1 | -1, world: World) => simulateRun({ ...inAir(), facing }, PRESS, world)[0]!.player.mode;
    expect(mode(1, starFrom(-1.5, 2))).toMatchObject({ kind: 'dash', side: -1 });
    expect(mode(-1, starFrom(0, 2))).toMatchObject({ kind: 'dash', side: -1, aim: { x: 0, y: 1 } });
    expect(mode(1, starFrom(0, 2))).toMatchObject({ kind: 'dash', side: 1 });
  });

  it('spends the one charge and sets the cooldown as a dash does', () => {
    const again = script({ steps: 1, dash: true }, { steps: 40 }, { steps: 1, dash: true }, { steps: 5 });
    const trace = simulateRun(inAir(), again, starFrom(0, 2));
    expect(trace.map((run) => run.dash)).toEqual(simulateRun(inAir(), again, TEST_ROOM).map((run) => run.dash));
    expect(trace.slice(dashSteps(DEFAULT_TUNING)).some(dashing)).toBe(false);
  });

  it('is the plain dash, to the bit, with no star in reach', () => {
    const hop = script({ steps: 20, move: 1, jump: true }, { steps: 1, move: 1, dash: true }, { steps: 60, move: 1 });
    expect(simulateRun(standing, hop, starFrom(0, 20, TEST_ROOM.spawn))).toStrictEqual(simulateRun(standing, hop, TEST_ROOM));
  });

  it('does not start into a floor the body stands on: no star is found and the press is a plain dash', () => {
    const world = starFrom(2, -1, TEST_ROOM.spawn);
    expect(slingStar(standing, world)).toBeNull();
    expect(simulateRun(standing, PRESS, world)[0]!.player.mode).not.toHaveProperty('aim');
  });

  it('stops dead at the first solid: against a wall, and standing on a floor', () => {
    const wall = exit(simulateRun(inAir(), PRESS, starFrom(2, 1.5))).player;
    expect(wall).toMatchObject({ pos: { x: 12 - PLAYER_BODY.halfWidth }, vel: { x: 0, y: 0 }, mode: { kind: 'airborne' } });
    const low = { x: 10, y: 3 };
    const floor = exit(simulateRun(inAir(low), PRESS, starFrom(1, -1, low))).player;
    expect(floor).toMatchObject({ pos: { y: 1 }, vel: { x: 0, y: 0 }, mode: { kind: 'grounded' } });
  });

  it('slips past a ledge corner as a rising jump does, and stops under a ledge it meets squarely', () => {
    const rise = (x: number) => exit(simulateRun(inAir({ x, y: 3 }), PRESS, starFrom(0, 3.4, { x, y: 3 }))).player.pos;
    const slipped = rise(9.2);
    expect(slipped.x).toBe(9 + PLAYER_BODY.halfWidth);
    expect(slipped.y).toBeCloseTo(3 + DASH_TILES, 9);
    expect(rise(8.9).y).toBe(5 - PLAYER_BODY.height);
  });

  it('fires no jump in mid air once it has left the floor', () => {
    const late = script({ steps: 1, dash: true }, { steps: 3 }, { steps: 1, jump: true }, { steps: 40 });
    const trace = simulateRun(standing, late, starFrom(1.5, 2, TEST_ROOM.spawn));
    expect(trace[0]!.player.mode).toHaveProperty('aim');
    expect(trace.some(({ player: { mode } }) => mode.kind === 'airborne' && mode.origin.via === 'jump')).toBe(false);
  });

  it('dies of the fall when it carries the body past the fall limit', () => {
    const at = { x: 10, y: 41 - PIT.fallLimit + 2 };
    const trace = simulateRun(inAir(at, 41, PIT), PRESS, starFrom(0, -3, at, PIT));
    expect(trace.find((run) => !dashing(run))!.player.mode).toEqual({ kind: 'dead', cause: 'fall' });
  });
});
