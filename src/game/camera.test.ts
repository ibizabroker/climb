import { describe, expect, it } from 'vitest';
import { DEFAULT_TUNING } from '../sim/tuning';
import { STEP_SECONDS } from '../sim/types';
import type { Player } from '../sim/types';
import { cameraView, followCamera, SKY_ABOVE_TOP_ROW_TILES } from './camera';
import type { CameraState } from './camera';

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
  const view = cameraView(visibleHeight, levelHeight);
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
    const view = cameraView(32, 250);
    const start: CameraState = { y: 100 };
    const next = followCamera(start, player(102, 0), view);
    expect(next.y).toBe(100);
  });

  it('looks ahead further while rising than while standing at the same height', () => {
    const view = cameraView(32, 250);
    const start: CameraState = { y: 100 };
    const rising = followCamera(start, player(106, 12), view);
    const still = followCamera(start, player(106, 0), view);
    expect(rising.y).toBeGreaterThan(still.y);
  });

  it('follows downward', () => {
    const view = cameraView(32, 250);
    const next = followCamera({ y: 100 }, player(90, -10), view);
    expect(next.y).toBeLessThan(100);
  });

  it('never shows below the floor or more than the margin above the top of the tower', () => {
    const view = cameraView(32, 250);
    expect(followCamera({ y: 16 }, player(0, 0), view).y).toBeGreaterThanOrEqual(16);
    expect(followCamera({ y: 237 }, player(249, 0), view).y).toBeLessThanOrEqual(
      250 + SKY_ABOVE_TOP_ROW_TILES - 16,
    );
  });
});
