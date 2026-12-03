import { describe, expect, it } from 'vitest';
import { deriveFeel } from './feel';
import { stepPlayer, spawnPlayer } from './player';
import { script } from './testkit';
import { DEFAULT_TUNING, type Tuning } from './tuning';
import { STEP_SECONDS, type Player } from './types';
import { NO_ENTITIES } from '../level/entities';
import { NO_POWERS } from './run-types';
import { FALL_LIMIT_TILES, type World } from './world';

const FLAT: World = {
  solids: [{ left: 0, bottom: 0, right: 400, top: 1 }],
  spawn: { x: 2, y: 1 },
  fallLimit: FALL_LIMIT_TILES,
  height: 100,
  entities: NO_ENTITIES,
  entry: NO_POWERS,
};

/** Continuous-time apex v^2/2g, which the 120 Hz integrator undershoots by about v*dt/2. */
const continuousApex = (t: Tuning) => (t.jumpVelocity * t.jumpVelocity) / (2 * t.gravity);

describe('deriveFeel', () => {
  it('reaches the discrete apex of the integrator', () => {
    // Speeds 20 - 0.4k for k = 1..49 stay positive, the apex is reached on step 49: dt * (50 * 20 - 0.4 * 50 * 51 / 2).
    const feel = deriveFeel(DEFAULT_TUNING);
    expect(feel.apexTiles).toBeCloseTo((50 * 20 - (0.4 * 50 * 51) / 2) / 120, 9);
    expect(feel.timeToApexSeconds).toBeCloseTo(49 / 120, 9);
  });

  it('stays within one step of the continuous apex and rise time', () => {
    const feel = deriveFeel(DEFAULT_TUNING);
    expect(Math.abs(feel.apexTiles - continuousApex(DEFAULT_TUNING))).toBeLessThan(
      DEFAULT_TUNING.jumpVelocity * STEP_SECONDS,
    );
    expect(Math.abs(feel.timeToApexSeconds - 5 / 12)).toBeLessThanOrEqual(STEP_SECONDS + 1e-9);
  });

  it('halves the apex when gravity doubles', () => {
    const doubled = deriveFeel({ ...DEFAULT_TUNING, gravity: 96 });
    expect(doubled.apexTiles).toBeCloseTo(deriveFeel(DEFAULT_TUNING).apexTiles / 2, 1);
  });

  it('reach follows the closed form with the fall speed cap', () => {
    // Rise 5/12 s. The fall at gravity 72 hits the 20 tiles/s cap after 20/72 s and
    // 25/9 tiles, then covers the other 25/6 - 25/9 tiles at the cap.
    const closed = 8 * (5 / 12 + 20 / 72 + (25 / 6 - 25 / 9) / 20);
    expect(Math.abs(deriveFeel(DEFAULT_TUNING).runningJumpReachTiles - closed)).toBeLessThan(
      8 * 2 * STEP_SECONDS,
    );
  });

  it('matches stepPlayer for a running full jump on flat ground', () => {
    const start: Player = { ...spawnPlayer(FLAT), vel: { x: DEFAULT_TUNING.runSpeed, y: 0 } };
    let player = start;
    let apex = 0;
    let airSteps = 0;
    const frames = script({ steps: 1, move: 1, jump: true }, { steps: 200, move: 1, jump: true });
    for (const frame of frames) {
      player = stepPlayer(player, frame, FLAT, DEFAULT_TUNING);
      if (player.mode.kind === 'grounded' && airSteps > 0) break;
      if (player.mode.kind !== 'grounded') airSteps++;
      apex = Math.max(apex, player.pos.y - FLAT.spawn.y);
    }
    const feel = deriveFeel(DEFAULT_TUNING);
    expect(apex).toBeCloseTo(feel.apexTiles, 9);
    expect(Math.abs(player.pos.x - start.pos.x - feel.runningJumpReachTiles)).toBeLessThan(
      DEFAULT_TUNING.runSpeed * 2 * STEP_SECONDS,
    );
  });
});
