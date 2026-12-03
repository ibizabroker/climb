import { describe, expect, it } from 'vitest';
import { entitiesOf, type Wind } from '../level/entities';
import { PLAYER_BODY } from './player';
import { NEW_CLIMB, NO_POWERS, startRun, withStateAt, type RunState, type StepContext } from './run-types';
import { script, simulateRun } from './testkit';
import { DEFAULT_TUNING, msToSteps } from './tuning';
import { IDLE_FRAME, STEP_HZ, type PlayerMode, type Side } from './types';
import { stepWind, WIND_DRIFT } from './wind';
import { FALL_LIMIT_TILES, type World } from './world';

const DRIFT = WIND_DRIFT / STEP_HZ;
const zone = (side: Side): Wind => ({ rect: { left: 6, bottom: 1, right: 20, top: 12 }, side });
const CRUMBLER = { left: 12, bottom: 7, right: 13, top: 11 };

/** A floor with a zone of wind over its middle and a crumbler standing in the zone. */
function field(...winds: Wind[]): World {
  return {
    solids: [{ left: 0, bottom: 0, right: 30, top: 1 }],
    spawn: { x: 2, y: 1 },
    fallLimit: FALL_LIMIT_TILES,
    height: 30,
    entities: entitiesOf({ winds, crumblers: [{ rect: CRUMBLER }] }),
    entry: NO_POWERS,
  };
}

const AIRBORNE: PlayerMode = { kind: 'airborne', origin: { via: 'jump' }, steps: 3, bufferedJump: null, fallFrom: 5 };
const at = (world: World, x: number, y: number, mode: PlayerMode = AIRBORNE): RunState => {
  const run = startRun(world, NEW_CLIMB);
  return { ...run, player: { pos: { x, y }, vel: { x: 2, y: -1 }, mode } };
};
const blow = (run: RunState, world: World) => {
  const step: StepContext = { before: run, input: IDLE_FRAME, world, tuning: DEFAULT_TUNING };
  return stepWind(run, step);
};

describe('wind', () => {
  it('moves an airborne body whose centre is in a zone the way it blows, by the drift for one step, and keeps its velocity', () => {
    for (const side of [-1, 1] as const) {
      const world = field(zone(side));
      const after = blow(at(world, 9, 3), world).player;
      expect(after.pos.x).toBeCloseTo(9 + side * DRIFT, 12);
      expect(after.pos.y).toBe(3);
      expect(after.vel).toEqual({ x: 2, y: -1 });
    }
  });

  it('reads the zone at the centre of the body, not its feet', () => {
    const world = field(zone(1));
    expect(blow(at(world, 9, 12 - PLAYER_BODY.height / 2 - 0.01), world).player.pos.x).toBeGreaterThan(9);
    expect(blow(at(world, 9, 12 - PLAYER_BODY.height / 2), world).player.pos.x).toBe(9);
  });

  it('returns the run itself outside every zone and in a world with none', () => {
    const world = field(zone(1));
    const outside = at(world, 3, 3);
    expect(blow(outside, world)).toBe(outside);
    const still = field();
    const inside = at(still, 9, 3);
    expect(blow(inside, still)).toBe(inside);
  });

  it('moves no grounded, wall-sliding or dashing body, so the dash answers a headwind', () => {
    const world = field(zone(-1));
    const modes: PlayerMode[] = [
      { kind: 'grounded' },
      { kind: 'wallSlide', side: 1, steps: 0, fallFrom: 5 },
      { kind: 'dash', side: 1, steps: 2, sinceGround: null, bufferedJump: null, fallFrom: 5 },
    ];
    for (const mode of modes) {
      const run = at(world, 9, 3, mode);
      expect(blow(run, world)).toBe(run);
    }
  });

  it('stops at a crumbler that stands, and carries the body on once the crumbler has fallen', () => {
    const world = field(zone(1));
    const touching = CRUMBLER.left - PLAYER_BODY.halfWidth;
    const run = at(world, touching - DRIFT / 2, 8);
    expect(blow(run, world).player.pos.x).toBe(touching);
    const fallen = { ...run, crumblers: withStateAt(run.crumblers, world.entities.crumblers[0]!.index, { kind: 'gone', steps: 0 }) };
    expect(blow(fallen, world).player.pos.x).toBeCloseTo(touching + DRIFT / 2, 12);
  });

  it('is steady: a jump through a tailwind lands as far ahead as the drift times its airborne steps, and a headwind as far back', () => {
    const jump = script({ steps: 1, move: 1, jump: true }, { steps: 20, move: 1, jump: true }, { steps: 80, move: 1 });
    const flight = (world: World) => simulateRun(startRun(world, { ...NEW_CLIMB, spawn: { x: 7, y: 1 } }), jump, world);
    const still = flight(field());
    const airborne = still.filter((run) => run.player.mode.kind === 'airborne').length;
    for (const side of [-1, 1] as const) {
      const windy = flight(field(zone(side)));
      expect(windy.at(-1)!.player.mode.kind).toBe('grounded');
      expect(windy.at(-1)!.player.pos.x - still.at(-1)!.player.pos.x).toBeCloseTo(side * airborne * DRIFT, 9);
    }
  });

  it('keeps the coyote grace of a wall-jump off either wall, with the stick away or let go, in a wind that blows the body off the wall, however soon it leaves the zone', () => {
    const slideSteps = 60;
    const walls = { [-1]: { left: 9, bottom: 1, right: 10, top: 40 }, [1]: { left: 20, bottom: 1, right: 21, top: 40 } };
    const besideWall = (wall: Side) => (wall === 1 ? walls[1].left - PLAYER_BODY.halfWidth : walls[-1].right + PLAYER_BODY.halfWidth);
    const walled = (wall: Side, ...winds: Wind[]): World => ({ ...field(...winds), solids: [{ left: 0, bottom: 0, right: 30, top: 1 }, walls[wall]] });
    const slide = (world: World, wall: Side, after: number, move: Side | 0) => {
      const start = startRun(world, { ...NEW_CLIMB, spawn: { x: besideWall(wall), y: 30 } });
      return simulateRun(start, script({ steps: slideSteps, move: wall }, { steps: after, move }, { steps: 1, move, jump: true }), world);
    };
    const grace = (wall: Side, move: Side | 0, ...winds: Wind[]) => {
      const fires = (after: number) => {
        const { mode } = slide(walled(wall, ...winds), wall, after, move).at(-1)!.player;
        return mode.kind === 'airborne' && mode.origin.via === 'wallJump';
      };
      let last = -1;
      while (fires(last + 1)) last++;
      return last;
    };
    const coyote = msToSteps(DEFAULT_TUNING.coyoteMs);
    const centre = slide(walled(1), 1, 0, 0)[slideSteps - 1]!.player.pos.y + PLAYER_BODY.height / 2;
    const sky = { left: 0, bottom: 1, right: 30, top: 40 };
    for (const wall of [-1, 1] as const) {
      const away = -wall as Side;
      const x = besideWall(wall);
      for (const move of [away, 0] as const) {
        const still = grace(wall, move);
        if (move === away) expect(still).toBe(coyote);
        expect({
          wall,
          move,
          toward: grace(wall, move, { rect: sky, side: wall }),
          away: grace(wall, move, { rect: sky, side: away }),
          leftThroughItsFarSide: grace(wall, move, { rect: { ...sky, ...(wall === 1 ? { left: x - 0.2 } : { right: x + 0.2 }) }, side: away }),
          fallenThroughItsBottom: grace(wall, move, { rect: { ...sky, bottom: centre - 0.1 }, side: away }),
        }).toEqual({ wall, move, toward: still, away: coyote, leftThroughItsFarSide: coyote, fallenThroughItsBottom: coyote });
      }
    }
  });

  it('leaves a Wisp press over a ledge to the jump buffer in still air, and spends Wisp when a headwind carries the body off the ledge first', () => {
    const LEDGE = { left: 10, bottom: 4, right: 20, top: 5 };
    const headwind: Wind = { rect: { left: 0, bottom: 1, right: 30, top: 12 }, side: -1 };
    const ledged = (...winds: Wind[]): World => ({ ...field(...winds), solids: [{ left: 0, bottom: 0, right: 30, top: 1 }, LEDGE] });
    const press = (world: World) => {
      const run = startRun(world, NEW_CLIMB);
      const x = LEDGE.left - PLAYER_BODY.halfWidth + 0.2;
      const mode: PlayerMode = { kind: 'airborne', origin: { via: 'drop' }, steps: 0, bufferedJump: null, fallFrom: 6 };
      const falling = { ...run, potion: { kind: 'wisp', stepsLeft: 500 } as const, player: { pos: { x, y: LEDGE.top + 0.6 }, vel: { x: 0, y: 0 }, mode } };
      return simulateRun(falling, script({ steps: 1, jump: true }), world)[0]!;
    };
    const still = press(ledged());
    expect(still.potion?.kind).toBe('wisp');
    expect(still.player.vel.y).toBeLessThan(0);
    const windy = press(ledged(headwind));
    expect(windy.potion).toBeNull();
    expect(windy.player.vel.y).toBe(DEFAULT_TUNING.jumpVelocity);
  });
});

