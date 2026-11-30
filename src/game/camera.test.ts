import { describe, expect, it } from 'vitest';
import { deriveFeel, skyAboveTop, TALLEST_TUNING } from '../sim/feel';
import { PLAYER_BODY, spawnPlayer, stepPlayer } from '../sim/player';
import { script, simulate, TOWER } from '../sim/testkit';
import { COLUMN_MAX_HEIGHT } from '../render/layout';
import { DEFAULT_TUNING, TUNING_RANGES, type Tuning } from '../sim/tuning';
import { meterHeight, TEST_ROOM } from '../sim/world';
import { IDLE_FRAME, STEP_HZ, STEP_SECONDS } from '../sim/types';
import type { Player } from '../sim/types';
import type { World } from '../sim/world';
import { cameraView, columnDrawHeight, followCamera } from './camera';
import type { CameraState, CameraView } from './camera';

const BODY_HEIGHT = 1;
const GROUNDED = { kind: 'grounded' } as const;

function player(y: number, vy: number): Player {
  return { pos: { x: 9, y }, vel: { x: 0, y: vy }, mode: GROUNDED };
}

function run(
  heights: readonly number[],
  speed: number,
  visibleHeight: number,
  levelHeight: number,
) {
  const view = cameraView(visibleHeight, levelHeight, DEFAULT_TUNING);
  let camera: CameraState = { y: view.minY };
  let worst = Infinity;
  for (const y of heights) {
    camera = followCamera(camera, player(y, speed), view);
    const margin = Math.min(y - (camera.y - visibleHeight / 2), camera.y + visibleHeight / 2 - (y + BODY_HEIGHT));
    worst = Math.min(worst, margin);
  }
  return { camera, worst };
}

function path(from: number, speed: number, seconds: number): number[] {
  const steps = Math.round(seconds / STEP_SECONDS);
  return Array.from({ length: steps }, (_, i) => from + speed * STEP_SECONDS * (i + 1));
}

describe('followCamera', () => {
  for (const visibleHeight of [32, 42]) {
    it(`keeps the player in a ${visibleHeight} tile view while rising at the jump speed`, () => {
      const speed = DEFAULT_TUNING.jumpVelocity;
      const { worst } = run(path(10, speed, 5), speed, visibleHeight, 250);
      expect(worst).toBeGreaterThan(0);
    });

    it(`keeps the player in a ${visibleHeight} tile view while falling at the maximum fall speed`, () => {
      const speed = -DEFAULT_TUNING.maxFallSpeed;
      const { worst } = run(path(200, speed, 5), speed, visibleHeight, 250);
      expect(worst).toBeGreaterThan(0);
    });
  }

  it('holds still while the player stays inside the dead zone', () => {
    const view = cameraView(32, 250, DEFAULT_TUNING);
    const start: CameraState = { y: 100 };
    const next = followCamera(start, player(102, 0), view);
    expect(next.y).toBe(100);
  });

  it('looks ahead further while rising than while standing at the same height', () => {
    const view = cameraView(32, 250, DEFAULT_TUNING);
    const start: CameraState = { y: 100 };
    const rising = followCamera(start, player(106, 12), view);
    const still = followCamera(start, player(106, 0), view);
    expect(rising.y).toBeGreaterThan(still.y);
  });

  it('follows downward', () => {
    const view = cameraView(32, 250, DEFAULT_TUNING);
    const next = followCamera({ y: 100 }, player(90, -10), view);
    expect(next.y).toBeLessThan(100);
  });

  it('never shows below the floor or more than the margin above the top of the tower', () => {
    const view = cameraView(32, 250, DEFAULT_TUNING);
    expect(followCamera({ y: 16 }, player(0, 0), view).y).toBeGreaterThanOrEqual(16);
    expect(followCamera({ y: 237 }, player(249, 0), view).y).toBeLessThanOrEqual(
      250 + skyAboveTop(DEFAULT_TUNING) - 16,
    );
  });
});

describe('the view at the top of the tower', () => {
  const onTopLedge: World = { ...TOWER, spawn: { x: 17 - PLAYER_BODY.halfWidth, y: TOWER.height } };
  for (const tuning of [DEFAULT_TUNING, { ...DEFAULT_TUNING, jumpVelocity: 26 }]) {
    const apexStep = Math.round(deriveFeel(tuning).timeToApexSeconds / STEP_SECONDS);
    const moves = {
      'a full jump': script({ steps: 2 * STEP_HZ, move: 1, jump: true }),
      'a full jump and a wall jump at its apex': script(
        { steps: apexStep, move: 1, jump: true },
        { steps: 1, move: 1 },
        { steps: 2 * STEP_HZ, move: 1, jump: true },
      ),
    };
    for (const [move, frames] of Object.entries(moves)) {
      for (const visibleHeight of [32, 42]) {
        it(`keeps the whole body in a ${visibleHeight} tile view for ${move} at jump velocity ${tuning.jumpVelocity}`, () => {
          const trace = simulate(spawnPlayer(onTopLedge), frames, onTopLedge, tuning);
          const view = cameraView(visibleHeight, TOWER.height, tuning);
          let camera: CameraState = { y: view.restMaxY };
          let headroom = Infinity;
          let highestCamera = camera.y;
          for (const player of trace) {
            camera = followCamera(camera, player, view);
            highestCamera = Math.max(highestCamera, camera.y);
            headroom = Math.min(headroom, camera.y + visibleHeight / 2 - (player.pos.y + PLAYER_BODY.height));
          }
          if (tuning === DEFAULT_TUNING) {
            expect(highestCamera, 'rests where it did').toBeLessThanOrEqual(TOWER.height + skyAboveTop(tuning) - visibleHeight / 2);
          }
          const wallJumped = trace.some((p) => p.mode.kind === 'airborne' && p.mode.origin.via === 'wallJump');
          expect(wallJumped).toBe(move.includes('wall jump'));
          expect(Math.max(...trace.map((p) => p.pos.y))).toBeGreaterThan(TOWER.height + deriveFeel(tuning).apexTiles - 0.1);
          expect(headroom).toBeGreaterThan(0);
        });
      }
    }
  }
});

describe('chained wall jumps between the sky walls at extreme in-range tunings', () => {
  const onTopLedge: World = { ...TOWER, spawn: { x: 17 - PLAYER_BODY.halfWidth, y: TOWER.height } };
  const atAWall = (p: Player) => p.pos.x === 1 + PLAYER_BODY.halfWidth || p.pos.x === 17 - PLAYER_BODY.halfWidth;

  function pingPong(tuning: Tuning): Player[] {
    let player = spawnPlayer(onTopLedge);
    let wasPressed = false;
    const trace: Player[] = [];
    for (let step = 0; step < 10 * STEP_HZ; step++) {
      const press: boolean = (step === 0 || (atAWall(player) && player.mode.kind !== 'grounded')) && !wasPressed;
      const move = player.vel.x < 0 ? -1 : 1;
      player = stepPlayer(player, { ...IDLE_FRAME, move, jumpHeld: true, jumpPressed: press }, onTopLedge, tuning);
      wasPressed = press;
      trace.push(player);
    }
    return trace;
  }

  function settledOnTop(view: CameraView): CameraState {
    let camera: CameraState = { y: view.minY };
    const standing = spawnPlayer(onTopLedge);
    for (let step = 0; step < 10 * STEP_HZ; step++) camera = followCamera(camera, standing, view);
    return camera;
  }

  const tunings: Tuning[] = [
    { ...DEFAULT_TUNING, gravity: TUNING_RANGES.gravity.min },
    { ...DEFAULT_TUNING, wallJumpVelocityX: TUNING_RANGES.wallJumpVelocityX.max, wallJumpVelocityY: TUNING_RANGES.wallJumpVelocityY.max },
  ];
  for (const tuning of tunings) {
    const name = `gravity ${tuning.gravity}, wall jump ${tuning.wallJumpVelocityX} by ${tuning.wallJumpVelocityY}`;
    const trace = pingPong(tuning);

    it(`climbs above the one-jump sky at ${name}`, () => {
      const peak = Math.max(...trace.map((p) => p.pos.y));
      expect(peak).toBeGreaterThan(TOWER.height + skyAboveTop(DEFAULT_TUNING));
    });

    it(`reads the meter no higher than the tower top at ${name}`, () => {
      const top = TOWER.height - TOWER.spawn.y;
      const readings = trace.map((p) => meterHeight(p, TOWER));
      expect(Math.max(...readings)).toBe(top);
    });

    for (const visibleHeight of [32, COLUMN_MAX_HEIGHT]) {
      it(`keeps the whole body in a ${visibleHeight} tile view at ${name}`, () => {
        const view = cameraView(visibleHeight, TOWER.height, tuning);
        let camera = settledOnTop(view);
        let worst = Infinity;
        for (const player of trace) {
          camera = followCamera(camera, player, view);
          const top = camera.y + visibleHeight / 2;
          const bottom = camera.y - visibleHeight / 2;
          worst = Math.min(worst, top - (player.pos.y + PLAYER_BODY.height), player.pos.y - bottom);
        }
        expect(worst).toBeGreaterThan(0);
      });
    }
  }
});

describe('columnDrawHeight', () => {
  for (const [name, levelHeight] of [['test room', TEST_ROOM.height], ['tower', TOWER.height]] as const) {
    for (const visibleHeight of [32, COLUMN_MAX_HEIGHT]) {
      it(`draws the ${name} column past the top of a ${visibleHeight} tile view at any tuning`, () => {
        for (const tuning of [DEFAULT_TUNING, TALLEST_TUNING]) {
          const view = cameraView(visibleHeight, levelHeight, tuning);
          expect(view.ceilingMaxY + visibleHeight / 2).toBeLessThanOrEqual(columnDrawHeight(levelHeight));
        }
      });
    }
  }
});
