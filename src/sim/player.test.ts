import { describe, expect, it } from 'vitest';
import { PLAYER_BODY, spawnPlayer, stepPlayer, WALL_CATCH_MS } from './player';
import { TEST_TOWER, TEST_TOWER_BANDS } from '../level/chunks/test-tower';
import { script, simulate, TOWER } from './testkit';
import { TALLEST_TUNING } from './feel';
import { DEFAULT_TUNING as T } from './tuning';
import { IDLE_FRAME, STEP_HZ, STEP_SECONDS as DT, type InputFrame, type Player, type Rect } from './types';
import { NO_ENTITIES } from '../level/entities';
import { NO_POWERS } from './run-types';
import { FALL_LIMIT_TILES, SKY_TILES, TEST_ROOM, type World } from './world';

const FLOOR: Rect = { left: 0, bottom: 0, right: 40, top: 1 };
const FLAT: World = {
  solids: [FLOOR],
  spawn: { x: 20, y: 1 },
  fallLimit: FALL_LIMIT_TILES,
  height: 100,
  entities: NO_ENTITIES,
  entry: NO_POWERS,
};

const stepsIn = (ms: number) => Math.round((ms * STEP_HZ) / 1000);

function rise(v: number): number {
  const lostPerStep = T.gravity * DT;
  const steps = Math.floor(v / lostPerStep);
  return DT * (steps * v - (lostPerStep * steps * (steps + 1)) / 2);
}

function riseWhenHeldFor(heldSteps: number): number {
  const lostPerStep = T.gravity * DT;
  const cap = T.jumpVelocity * T.jumpCutMultiplier;
  let height = 0;
  let v = T.jumpVelocity;
  for (let i = 1; i < heldSteps; i++) {
    v -= lostPerStep;
    height += v * DT;
  }
  return height + rise(Math.min(v, cap));
}

const apexAbove = (trace: readonly Player[], y: number) =>
  Math.max(...trace.map((p) => p.pos.y)) - y;

const firstStep = (trace: readonly Player[], kind: Player['mode']['kind']) => {
  const index = trace.findIndex((p) => p.mode.kind === kind);
  if (index < 0) throw new Error(`the trace never becomes ${kind}`);
  return index;
};

function isInsideSolid(player: Player, world: World): boolean {
  return world.solids.some(
    (s) =>
      player.pos.x + PLAYER_BODY.halfWidth > s.left &&
      player.pos.x - PLAYER_BODY.halfWidth < s.right &&
      player.pos.y + PLAYER_BODY.height > s.bottom &&
      player.pos.y < s.top,
  );
}

describe('running', () => {
  it('accelerates to the run speed and holds it', () => {
    const trace = simulate(spawnPlayer(FLAT), script({ steps: 120, move: 1 }), FLAT);
    const rampSteps = Math.ceil(T.runSpeed / (T.runAcceleration * DT));

    expect(trace[2]?.vel.x).toBeCloseTo(3 * T.runAcceleration * DT, 9);
    expect(trace[rampSteps]?.vel.x).toBe(T.runSpeed);
    expect(trace[119]?.vel.x).toBe(T.runSpeed);
    expect(trace[119]?.mode.kind).toBe('grounded');
  });

  it('brakes to a stop when the input is released', () => {
    const trace = simulate(
      spawnPlayer(FLAT),
      script({ steps: 60, move: -1 }, { steps: 60 }),
      FLAT,
    );
    expect(trace[59]?.vel.x).toBe(-T.runSpeed);
    expect(trace[119]?.vel.x).toBe(0);
  });

  it('steers more slowly in the air', () => {
    const start = spawnPlayer({ ...FLAT, spawn: { x: 20, y: 10 } });
    const [afterOne] = simulate(start, script({ steps: 1, move: 1 }), FLAT);
    expect(afterOne?.vel.x).toBeCloseTo(T.runAcceleration * T.airControl * DT, 9);
  });
});

describe('jumping', () => {
  const start = spawnPlayer(FLAT);

  it('reaches the full apex while jump is held', () => {
    const trace = simulate(start, script({ steps: 120, jump: true }), FLAT);
    const apex = apexAbove(trace, start.pos.y);

    expect(Math.abs(apex - rise(T.jumpVelocity))).toBeLessThan(0.05);
    expect(apex).toBeCloseTo(rise(T.jumpVelocity), 9);
    expect(trace[119]?.mode.kind).toBe('grounded');
  });

  it('reaches less than half the full apex on a one-step tap', () => {
    const trace = simulate(start, script({ steps: 1, jump: true }, { steps: 120 }), FLAT);
    const apex = apexAbove(trace, start.pos.y);

    expect(apex).toBeCloseTo(rise(T.jumpVelocity * T.jumpCutMultiplier), 9);
    expect(apex).toBeLessThan(rise(T.jumpVelocity) / 2);
  });

  it.each([4, 6])('stays under half the full apex when held for %i steps', (heldSteps) => {
    const trace = simulate(
      start,
      script({ steps: heldSteps, jump: true }, { steps: 120 }),
      FLAT,
    );
    const apex = apexAbove(trace, start.pos.y);

    expect(apex).toBeCloseTo(riseWhenHeldFor(heldSteps), 9);
    expect(apex).toBeLessThan(rise(T.jumpVelocity) / 2);
  });

  it('does not jump again while jump stays held', () => {
    const trace = simulate(start, script({ steps: 240, jump: true }), FLAT);
    const landed = trace.findIndex((p, i) => i > 0 && p.mode.kind === 'grounded');
    expect(landed).toBeGreaterThan(0);
    expect(trace.slice(landed).every((p) => p.mode.kind === 'grounded')).toBe(true);
  });

  it('falls faster than it rises and never exceeds the maximum fall speed', () => {
    const high = spawnPlayer({ ...FLAT, spawn: { x: 20, y: 30 } });
    const trace = simulate(high, script({ steps: 80 }), FLAT);

    expect(trace[0]?.vel.y).toBeCloseTo(-T.gravity * T.fallGravityMultiplier * DT, 9);
    expect(Math.min(...trace.map((p) => p.vel.y))).toBe(-T.maxFallSpeed);
  });
});

describe('coyote time', () => {
  const LEDGE: Rect = { left: 0, bottom: 0, right: 10, top: 5 };
  const world: World = { ...FLAT, solids: [LEDGE], spawn: { x: 9.5, y: 5 } };
  const start = spawnPlayer(world);
  const coyoteSteps = stepsIn(T.coyoteMs);
  const leftLedgeAt = firstStep(simulate(start, script({ steps: 60, move: 1 }), world), 'airborne');

  const pressAfterLeaving = (steps: number) => {
    const pressAt = leftLedgeAt + steps;
    const frames = script({ steps: pressAt, move: 1 }, { steps: 1, move: 1, jump: true });
    return simulate(start, frames, world)[pressAt];
  };

  it('jumps when pressed on the last step of the window', () => {
    const player = pressAfterLeaving(coyoteSteps);
    expect(player?.vel.y).toBe(T.jumpVelocity);
    expect(player?.mode).toMatchObject({ kind: 'airborne', origin: { via: 'jump' } });
  });

  it('jumps when pressed on the step that leaves the ledge', () => {
    expect(pressAfterLeaving(0)?.vel.y).toBe(T.jumpVelocity);
  });

  it('does not jump when pressed one step after the window', () => {
    const player = pressAfterLeaving(coyoteSteps + 1);
    expect(player?.vel.y).toBeLessThan(0);
    expect(player?.mode).toMatchObject({ kind: 'airborne', origin: { via: 'ledge' } });
  });

  it.each([1, 2, coyoteSteps])(
    'jumps up, not off the wall, %i steps after a ledge that ends beside a wall',
    (steps) => {
      const wall: Rect = { left: 10.9, bottom: -10, right: 12, top: 20 };
      const beside: World = { ...world, solids: [LEDGE, wall] };
      const pressAt = leftLedgeAt + steps;
      const frames = script({ steps: pressAt, move: 1 }, { steps: 1, move: 1, jump: true });
      const player = simulate(spawnPlayer(beside), frames, beside)[pressAt];

      expect(player?.vel.y).toBe(T.jumpVelocity);
      expect(player?.mode).toMatchObject({ kind: 'airborne', origin: { via: 'jump' } });
    },
  );

  it('slides on that wall once the window has passed', () => {
    const wall: Rect = { left: 10.9, bottom: -10, right: 12, top: 20 };
    const beside: World = { ...world, solids: [LEDGE, wall] };
    const frames = script({ steps: leftLedgeAt + coyoteSteps + 2, move: 1 });
    const trace = simulate(spawnPlayer(beside), frames, beside);
    expect(trace[leftLedgeAt + coyoteSteps]?.mode.kind).toBe('airborne');
    expect(trace[leftLedgeAt + coyoteSteps + 1]?.mode).toMatchObject({ kind: 'wallSlide', side: 1 });
  });

  it('allows one coyote jump, not two', () => {
    const frames = script(
      { steps: leftLedgeAt + 2, move: 1 },
      { steps: 1, jump: true },
      { steps: 1 },
      { steps: 1, jump: true },
    );
    const trace = simulate(start, frames, world);
    const last = trace[trace.length - 1];
    expect(last?.vel.y).toBeLessThan(T.jumpVelocity);
    expect(last?.mode).toMatchObject({ origin: { via: 'jump' }, bufferedJump: 0 });
  });
});

describe('jump buffer', () => {
  const world: World = { ...FLAT, spawn: { x: 20, y: 4 } };
  const start = spawnPlayer(world);
  const bufferSteps = stepsIn(T.jumpBufferMs);
  const landsAt = firstStep(simulate(start, script({ steps: 120 }), world), 'grounded');

  const pressBeforeLanding = (steps: number) => {
    const frames = script(
      { steps: landsAt - steps },
      { steps: 1, jump: true },
      { steps: steps + 10 },
    );
    return simulate(start, frames, world);
  };

  it('fires on the landing step when pressed at the start of the window', () => {
    const landing = pressBeforeLanding(bufferSteps)[landsAt];
    expect(landing?.pos.y).toBe(FLOOR.top);
    expect(landing?.vel.y).toBe(T.jumpVelocity);
    expect(landing?.mode).toMatchObject({ kind: 'airborne', origin: { via: 'jump' } });
  });

  it('fires on the landing step when pressed one step before landing', () => {
    expect(pressBeforeLanding(1)[landsAt]?.vel.y).toBe(T.jumpVelocity);
  });

  it('does not fire when pressed one step before the window', () => {
    const trace = pressBeforeLanding(bufferSteps + 1);
    expect(trace[landsAt]?.mode.kind).toBe('grounded');
    expect(trace[landsAt + 5]?.mode.kind).toBe('grounded');
  });
});

describe('wall slide and wall jump', () => {
  const WALL: Rect = { left: 10, bottom: 1, right: 11, top: 40 };
  const atWall = WALL.left - PLAYER_BODY.halfWidth;
  const world: World = { ...FLAT, solids: [FLOOR, WALL], spawn: { x: atWall, y: 30 } };
  const start = spawnPlayer(world);
  const lockSteps = stepsIn(T.wallJumpLockMs);
  const slideSteps = 60;

  it('caps the fall at the wall-slide speed while pressing into the wall', () => {
    const sliding = simulate(start, script({ steps: slideSteps, move: 1 }), world);
    const free = simulate(start, script({ steps: slideSteps }), world);

    expect(sliding[slideSteps - 1]?.mode).toMatchObject({ kind: 'wallSlide', side: 1 });
    expect(sliding[slideSteps - 1]?.vel.y).toBe(-T.wallSlideSpeed);
    expect(free[slideSteps - 1]?.mode.kind).toBe('airborne');
    expect(free[slideSteps - 1]?.vel.y).toBeLessThan(-T.wallSlideSpeed);
  });

  it('stops sliding when the input lets go of the wall', () => {
    const trace = simulate(start, script({ steps: slideSteps, move: 1 }, { steps: 1 }), world);
    expect(trace[slideSteps]?.mode).toMatchObject({
      kind: 'airborne',
      origin: { via: 'wall', from: 1 },
    });
  });

  describe.each([
    ['the default tuning', T],
    ['full air control', { ...T, airControl: 1 }],
  ])('after steering away from the wall with %s', (_, tuning) => {
    const coyoteSteps = stepsIn(tuning.coyoteMs);
    const pressAfterLeaving = (steps: number) => {
      const pressAt = slideSteps + steps;
      const frames = script(
        { steps: slideSteps, move: 1 },
        { steps, move: -1 },
        { steps: 1, move: -1, jump: true },
      );
      return simulate(start, frames, world, tuning)[pressAt];
    };

    it('still wall-jumps on the last step of the coyote window', () => {
      expect(pressAfterLeaving(coyoteSteps)?.vel).toEqual({
        x: -tuning.wallJumpVelocityX,
        y: tuning.wallJumpVelocityY,
      });
    });

    it('wall-jumps when the press and the turn share a step', () => {
      expect(pressAfterLeaving(0)?.vel.y).toBe(tuning.wallJumpVelocityY);
    });

    it('does not jump one step after the window', () => {
      const player = pressAfterLeaving(coyoteSteps + 1);
      expect(player?.vel.y).toBeLessThan(0);
      expect(player?.mode).toMatchObject({ origin: { via: 'wall' }, bufferedJump: 0 });
    });
  });

  describe('wall grace away from the wall', () => {
    const press: InputFrame = { ...IDLE_FRAME, move: 1, jumpHeld: true, jumpPressed: true };
    const justLeft = (pos: Player['pos']): Player => ({
      pos,
      vel: { x: 0, y: -T.wallSlideSpeed },
      mode: {
        kind: 'airborne',
        origin: { via: 'wall', from: 1 },
        steps: 1,
        bufferedJump: null,
        fallFrom: pos.y,
      },
    });

    it('does not wall-jump after sliding off the bottom of the wall into open air', () => {
      const SHORT_WALL: Rect = { left: 10, bottom: 20, right: 11, top: 40 };
      const open: World = { ...FLAT, solids: [FLOOR, SHORT_WALL], spawn: { x: atWall, y: 20.5 } };
      const frames = script({ steps: 200, move: 1 });
      const trace = simulate(spawnPlayer(open), frames, open);
      const slidOffAt = trace.findIndex(
        (p, i) => p.mode.kind === 'airborne' && trace[i - 1]?.mode.kind === 'wallSlide',
      );
      const below = trace[slidOffAt];
      if (!below) throw new Error('the body never slid off the wall');
      expect(below.mode).toMatchObject({ origin: { via: 'wall', from: 1 }, steps: 0 });
      expect(below.pos.y + PLAYER_BODY.height).toBeLessThanOrEqual(SHORT_WALL.bottom);

      const pressed = stepPlayer(below, press, open, T);
      expect(pressed.vel.y).toBeLessThan(0);
      expect(pressed.mode).toMatchObject({ origin: { via: 'wall' }, bufferedJump: 0 });
    });

    it('wall-jumps while the body still overlaps the wall vertically', () => {
      const SHORT_WALL: Rect = { left: 10, bottom: 20, right: 11, top: 40 };
      const open: World = { ...FLAT, solids: [FLOOR, SHORT_WALL], spawn: world.spawn };
      const headBesideWall = { x: atWall - 0.1, y: SHORT_WALL.bottom - PLAYER_BODY.height + 0.2 };
      const pressed = stepPlayer(justLeft(headBesideWall), { ...press, move: -1 }, open, T);
      expect(pressed.mode).toMatchObject({ origin: { via: 'wallJump', from: 1 } });
    });

    it.each([
      ['the default tuning', T],
      ['full air control', { ...T, airControl: 1 }],
    ])('does not wall-jump from farther than steering can drift in the window with %s', (_, tuning) => {
      const gainPerStep = tuning.runAcceleration * tuning.airControl * DT;
      let farthestDrift = 0;
      for (let step = 1; step <= stepsIn(tuning.coyoteMs) + 1; step++) {
        farthestDrift += Math.min(step * gainPerStep, tuning.runSpeed) * DT;
      }
      const pressAt = (gap: number) =>
        stepPlayer(justLeft({ x: atWall - gap, y: 30 }), { ...press, move: 0 }, world, tuning);

      expect(pressAt(farthestDrift).mode).toMatchObject({ origin: { via: 'wallJump', from: 1 } });

      const far = pressAt(farthestDrift + 0.05);
      expect(far.vel.y).toBeLessThan(0);
      expect(far.mode).toMatchObject({ origin: { via: 'wall' }, bufferedJump: 0 });
    });
  });

  it('jumps away from the wall and ignores input for the lock time', () => {
    const frames = script(
      { steps: slideSteps, move: 1 },
      { steps: lockSteps + 2, move: 1, jump: true },
    );
    const trace = simulate(start, frames, world);
    const launch = trace[slideSteps];

    expect(launch?.vel).toEqual({ x: -T.wallJumpVelocityX, y: T.wallJumpVelocityY });
    expect(launch?.mode).toMatchObject({ kind: 'airborne', origin: { via: 'wallJump', from: 1 } });

    for (let step = 1; step <= lockSteps; step++) {
      expect(trace[slideSteps + step]?.vel.x).toBe(-T.wallJumpVelocityX);
    }
    expect(trace[slideSteps + lockSteps]?.pos.x).toBeCloseTo(
      atWall - T.wallJumpVelocityX * lockSteps * DT,
      9,
    );
    expect(trace[slideSteps + lockSteps + 1]?.vel.x).toBeCloseTo(
      -T.wallJumpVelocityX + T.runAcceleration * T.airControl * DT,
      9,
    );
  });

  it('wall-jumps from a wall it touches without pressing into it', () => {
    const frames = script({ steps: 10 }, { steps: 1, jump: true });
    const launch = simulate(start, frames, world)[10];
    expect(launch?.vel).toEqual({ x: -T.wallJumpVelocityX, y: T.wallJumpVelocityY });
  });

  it('jumps straight up when standing against a wall', () => {
    const grounded = spawnPlayer({ ...world, spawn: { x: atWall, y: FLOOR.top } });
    const [launch] = simulate(grounded, script({ steps: 1, move: 1, jump: true }), world);
    expect(launch?.vel).toEqual({ x: 0, y: T.jumpVelocity });
  });
});

describe('corner correction', () => {
  const LEDGE: Rect = { left: 20, bottom: 3, right: 24, top: 4 };
  const world: World = { ...FLAT, solids: [FLOOR, LEDGE] };
  const underLedge = LEDGE.bottom - PLAYER_BODY.height;
  const jumpWithOverlap = (overlap: number) => {
    const x = LEDGE.left - PLAYER_BODY.halfWidth + overlap;
    const start = spawnPlayer({ ...world, spawn: { x, y: FLOOR.top } });
    return simulate(start, script({ steps: 120, jump: true }), world);
  };

  it('passes a ledge corner it clips within the correction width', () => {
    const trace = jumpWithOverlap(T.cornerCorrection - 0.05);
    expect(apexAbove(trace, FLOOR.top)).toBeCloseTo(rise(T.jumpVelocity), 9);
    expect(trace[60]?.pos.x).toBe(LEDGE.left - PLAYER_BODY.halfWidth);
  });

  it('stops under a ledge corner it clips beyond the correction width', () => {
    const trace = jumpWithOverlap(T.cornerCorrection + 0.05);
    expect(Math.max(...trace.map((p) => p.pos.y))).toBe(underLedge);
  });
});

describe('dead', () => {
  it('stays put', () => {
    const dead: Player = { ...spawnPlayer(FLAT), mode: { kind: 'dead', cause: 'fall' } };
    const next = stepPlayer(dead, { ...IDLE_FRAME, move: 1, jumpHeld: true, jumpPressed: true }, FLAT, T);
    expect(next).toBe(dead);
  });
});

describe('fall death', () => {
  const dropOf = (tiles: number) => {
    const ledge: Rect = { left: 0, bottom: 1, right: 10, top: 1 + tiles };
    const world: World = { ...FLAT, solids: [FLOOR, ledge], spawn: { x: 9.5, y: ledge.top } };
    return simulate(spawnPlayer(world), script({ steps: 3 * STEP_HZ, move: 1 }), world);
  };

  it('kills a fall of one screen height plus one tile before it lands', () => {
    const trace = dropOf(FALL_LIMIT_TILES + 1);
    expect(trace.at(-1)?.mode.kind).toBe('dead');
    expect(Math.max(...trace.map((p) => p.pos.y))).toBeGreaterThan(FALL_LIMIT_TILES);
  });

  it('spares a fall of one screen height minus one tile', () => {
    const trace = dropOf(FALL_LIMIT_TILES - 1);
    expect(trace.some((p) => p.mode.kind === 'dead')).toBe(false);
    expect(trace.at(-1)?.mode.kind).toBe('grounded');
  });

  it('counts the fall from the apex of a jump', () => {
    const ledge: Rect = { left: 0, bottom: 1, right: 10, top: 1 + FALL_LIMIT_TILES - 1 };
    const world: World = { ...FLAT, solids: [FLOOR, ledge], spawn: { x: 9.5, y: ledge.top } };
    const frames = script({ steps: 1, move: 1, jump: true }, { steps: 6 * STEP_HZ, move: 1 });
    const trace = simulate(spawnPlayer(world), frames, world);
    expect(trace.at(-1)?.mode.kind).toBe('dead');
  });

  describe('after a wall slide', () => {
    const slideOff = (wallBottom: number) => {
      const wall: Rect = { left: 10, bottom: wallBottom, right: 11, top: wallBottom + 2 * FALL_LIMIT_TILES };
      const world: World = {
        ...FLAT,
        solids: [FLOOR, wall],
        spawn: { x: wall.left - PLAYER_BODY.halfWidth, y: wall.top - 1 },
      };
      return simulate(spawnPlayer(world), script({ steps: 24 * STEP_HZ, move: 1 }), world);
    };

    it('lets a slide run any length, because sliding is controlled descent', () => {
      const trace = slideOff(FLOOR.top);
      expect(trace.some((p) => p.mode.kind === 'dead')).toBe(false);
      expect(trace.some((p) => p.mode.kind === 'wallSlide')).toBe(true);
      expect(trace.at(-1)?.mode.kind).toBe('grounded');
    });

    it('measures the drop off the bottom of the wall from where the slide ended', () => {
      expect(slideOff(FLOOR.top + FALL_LIMIT_TILES - 1).some((p) => p.mode.kind === 'dead')).toBe(false);
      expect(slideOff(FLOOR.top + FALL_LIMIT_TILES + 1).at(-1)?.mode.kind).toBe('dead');
    });
  });

  describe('beside a wall', () => {
    const catchSteps = stepsIn(WALL_CATCH_MS);
    const besideWall = (spawnY: number, wallBottom: number): World => {
      const wall: Rect = { left: 10, bottom: wallBottom, right: 11, top: spawnY + 1 };
      return { ...FLAT, solids: [FLOOR, wall], spawn: { x: wall.left - PLAYER_BODY.halfWidth, y: spawnY } };
    };
    const firstStop = (trace: readonly Player[]) =>
      trace.find((p) => p.mode.kind === 'grounded' || p.mode.kind === 'dead')?.mode.kind;

    it('kills a three-screen fall that brushes the wall for one step a second', () => {
      const world = besideWall(FLOOR.top + 3 * FALL_LIMIT_TILES, FLOOR.top);
      const brushEachSecond = Array.from({ length: 8 }, () => [
        { steps: STEP_HZ - 1 },
        { steps: 1, move: 1 as const },
      ]).flat();
      const trace = simulate(spawnPlayer(world), script(...brushEachSecond), world);
      expect(trace.filter((p) => p.mode.kind === 'wallSlide').length).toBeGreaterThan(0);
      expect(firstStop(trace)).toBe('dead');
    });

    const freeFallSteps = 137;
    const freeFallThenSlide = (slideSteps: number) => {
      const world = besideWall(FLOOR.top + 50, FLOOR.top);
      const frames = script({ steps: freeFallSteps }, { steps: slideSteps, move: 1 }, { steps: 6 * STEP_HZ });
      const trace = simulate(spawnPlayer(world), frames, world);
      const slideEnd = trace[freeFallSteps + slideSteps - 1]!.pos.y;
      return { trace, slideEnd, drop: world.spawn.y - FLOOR.top };
    };

    it('measures a drop after a slide held for the catch time from where the slide ended', () => {
      const { trace, slideEnd, drop } = freeFallThenSlide(catchSteps);
      expect(drop).toBeGreaterThan(FALL_LIMIT_TILES);
      expect(slideEnd - FLOOR.top).toBeLessThan(FALL_LIMIT_TILES);
      expect(firstStop(trace)).toBe('grounded');
    });

    it('keeps counting the fall through a slide one step shorter than the catch time', () => {
      expect(firstStop(freeFallThenSlide(catchSteps - 1).trace)).toBe('dead');
    });

    it('spares a slide down a whole shaft-tall wall and an 8 tile drop off its bottom', () => {
      const world = besideWall(FLOOR.top + 8 + 40, FLOOR.top + 8);
      const trace = simulate(spawnPlayer(world), script({ steps: 20 * STEP_HZ, move: 1 }), world);
      expect(trace.some((p) => p.mode.kind === 'wallSlide')).toBe(true);
      expect(firstStop(trace)).toBe('grounded');
    });
  });

  it('forgets the fall on landing', () => {
    const ledge: Rect = { left: 0, bottom: 1, right: 10, top: 1 + FALL_LIMIT_TILES - 1 };
    const mid: Rect = { left: 10, bottom: 1, right: 20, top: 1 + FALL_LIMIT_TILES / 2 };
    const world: World = { ...FLAT, solids: [FLOOR, ledge, mid], spawn: { x: 9.5, y: ledge.top } };
    const trace = simulate(spawnPlayer(world), script({ steps: 3 * STEP_HZ, move: 1 }), world);
    expect(trace.some((p) => p.mode.kind === 'dead')).toBe(false);
  });
});

describe('random input', () => {
  it.each([
    ['the test room', TEST_ROOM],
    ['the test tower', TOWER],
  ])('keeps the player out of solids in %s for 30 seconds', (_, world) => {
    let seed = 42;
    const random = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };

    let player = spawnPlayer(world);
    let frame: InputFrame = IDLE_FRAME;
    for (let step = 0; step < 30 * STEP_HZ; step++) {
      if (step % 6 === 0) {
        const jumpHeld = random() < 0.5;
        const move = random() < 0.4 ? -1 : random() < 0.66 ? 1 : 0;
        frame = { ...IDLE_FRAME, move, jumpHeld, jumpPressed: jumpHeld && !frame.jumpHeld };
      } else {
        frame = { ...frame, jumpPressed: false };
      }
      player = stepPlayer(player, frame, world, T);
      if (isInsideSolid(player, world)) throw new Error(`inside a solid at step ${step}`);
    }
    expect(Number.isFinite(player.pos.x) && Number.isFinite(player.pos.y)).toBe(true);
  });
});

describe('the test room', () => {
  it('lets wall jumps alone climb the shaft to the top ledge', () => {
    const shaftLeft = 13 + PLAYER_BODY.halfWidth;
    const shaftRight = 17 - PLAYER_BODY.halfWidth;
    const topLedge = 15;

    let player = spawnPlayer(TEST_ROOM);
    let reachedTop = false;
    for (let step = 0; step < 20 * STEP_HZ && !reachedTop; step++) {
      const { pos, mode } = player;
      const inAir = mode.kind !== 'grounded';
      let frame: InputFrame;
      if (!inAir && pos.x < 15) {
        frame = { ...IDLE_FRAME, move: 1, jumpHeld: false, jumpPressed: false };
      } else if (!inAir) {
        frame = { ...IDLE_FRAME, move: 1, jumpHeld: true, jumpPressed: true };
      } else if (pos.x === shaftRight) {
        frame = { ...IDLE_FRAME, move: -1, jumpHeld: true, jumpPressed: true };
      } else if (pos.x === shaftLeft && pos.y < topLedge - 1) {
        frame = { ...IDLE_FRAME, move: 1, jumpHeld: true, jumpPressed: true };
      } else {
        const heading = player.vel.x < 0 ? -1 : 1;
        frame = { ...IDLE_FRAME, move: heading, jumpHeld: true, jumpPressed: false };
      }
      player = stepPlayer(player, frame, TEST_ROOM, T);
      reachedTop = player.mode.kind === 'grounded' && player.pos.y === topLedge;
    }
    expect(reachedTop).toBe(true);
  });
});

describe('the test tower', () => {
  it('spawns the player standing', () => {
    expect(spawnPlayer(TOWER).mode.kind).toBe('grounded');
  });

  for (const [name, tuning] of [['default', T], ['tallest in-range', TALLEST_TUNING]] as const) {
    it(`keeps a running jump off the top ledge inside the column at ${name} tuning`, () => {
      const world: World = { ...TOWER, spawn: { x: 14, y: TOWER.height } };
      let player = spawnPlayer(world);
      expect(player.mode.kind).toBe('grounded');
      let widest = { left: player.pos.x, right: player.pos.x };
      for (let step = 0; step < 30 * STEP_HZ; step++) {
        player = stepPlayer(player, { ...IDLE_FRAME, move: 1, jumpHeld: true, jumpPressed: step % 30 === 0 }, world, tuning);
        widest = { left: Math.min(widest.left, player.pos.x), right: Math.max(widest.right, player.pos.x) };
      }
      expect(widest.left - PLAYER_BODY.halfWidth).toBeGreaterThanOrEqual(1);
      expect(widest.right + PLAYER_BODY.halfWidth).toBeLessThanOrEqual(TEST_TOWER.width - 1);
    });
  }

  it('spares a drop from just under the ceiling onto the top row', () => {
    const underCeiling = TOWER.height + SKY_TILES - PLAYER_BODY.height;
    const world: World = { ...TOWER, spawn: { x: 15, y: underCeiling } };
    const trace = simulate(spawnPlayer(world), script({ steps: 5 * STEP_HZ }), world);
    expect(trace.some((p) => p.mode.kind === 'dead')).toBe(false);
    expect([trace.at(-1)?.mode.kind, trace.at(-1)?.pos.y]).toEqual(['grounded', TOWER.height]);
  });

  it('lets the player slide the whole shaft wall at the capped slide speed', () => {
    const shaft = TEST_TOWER_BANDS.find((b) => b.name === 'shaft')!.shaft!;
    const world: World = {
      ...TOWER,
      spawn: { x: shaft.interiorLeft + PLAYER_BODY.halfWidth, y: shaft.wallTop - 1 },
    };
    const trace = simulate(spawnPlayer(world), script({ steps: 20 * STEP_HZ, move: -1 }), world);
    expect(shaft.wallTop - shaft.wallBottom).toBeGreaterThan(world.fallLimit);
    expect(trace.some((p) => p.mode.kind === 'dead')).toBe(false);
    expect(trace.at(-1)?.mode.kind).toBe('grounded');
    expect(trace.at(-1)!.pos.y).toBeLessThan(shaft.wallBottom);
  });
});
