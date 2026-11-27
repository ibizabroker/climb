import { describe, expect, it } from 'vitest';
import { PLAYER_BODY, spawnPlayer, stepPlayer } from '../../sim/player';
import { DEFAULT_TUNING } from '../../sim/tuning';
import { STEP_HZ, type InputFrame, type Player } from '../../sim/types';
import { FALL_LIMIT_TILES, type World } from '../../sim/world';
import type { Level } from '../chunk';
import { parseChunk } from '../chunk';
import { TEST_TOWER, TEST_TOWER_BANDS } from './test-tower';
import type { Band, Ledge } from './test-tower';

const T = DEFAULT_TUNING;
const BODY_WIDTH = 0.7;
const MARGIN = 0.85;

const apex = (v: number) => (v * v) / (2 * T.gravity);
const fullApex = apex(T.jumpVelocity);

function reach(v: number, rise: number): number {
  const up = v / T.gravity;
  const down = Math.sqrt((2 * (apex(v) - rise)) / (T.gravity * T.fallGravityMultiplier));
  return T.runSpeed * (up + down);
}

const level: Level = parseChunk(TEST_TOWER);

function solidAt(x: number, y: number): boolean {
  return level.solids.some((s) => s.left <= x && x < s.right && s.bottom <= y && y < s.top);
}

function standable(l: Ledge): boolean {
  for (let x = l.left; x < l.right; x++) {
    if (!solidAt(x + 0.5, l.top - 0.5)) return false;
    if (solidAt(x + 0.5, l.top + 0.5) || solidAt(x + 0.5, l.top + 1.5)) return false;
  }
  return true;
}

function horizontalGap(a: Ledge, b: Ledge): number {
  return Math.max(0, b.left - a.right, a.left - b.right);
}

const HALF = PLAYER_BODY.halfWidth;
type Move = InputFrame['move'];

/** What a jumper does on each step, given the steps since the run began and the player. */
type Policy = (step: number, player: Player) => InputFrame;

/**
 * Plays one jump from standing at `x` on `from` and reports whether it lands
 * on `to`. Every solid near the two ledges takes part, so a jump that bonks
 * its head on a ledge above falls short. `headroom` lowers the underside of
 * every solid above the launch by that many tiles, so a jump that only grazes
 * one fails too. A wall jump counts as a miss.
 */
function lands(from: Ledge, to: Ledge, x: number, policy: Policy, headroom = 0): boolean {
  const low = Math.min(from.top, to.top);
  const solids = level.solids
    .filter((r) => r.top > low - 8 && r.bottom < Math.max(from.top, to.top) + 8)
    .map((r) => (r.bottom > from.top ? { ...r, bottom: r.bottom - headroom } : r));
  const world: World = { solids, spawn: { x, y: from.top }, fallLimit: FALL_LIMIT_TILES, height: level.height };
  let player = spawnPlayer(world);
  let left = false;
  for (let step = 0; step < 3 * STEP_HZ; step++) {
    player = stepPlayer(player, policy(step, player), world, T);
    const { mode, pos } = player;
    if (mode.kind === 'airborne' && mode.origin.via === 'wallJump') return false;
    if (mode.kind === 'dead' || pos.y < low - 2) return false;
    if (mode.kind !== 'grounded') left = true;
    else if (left) return pos.y === to.top && pos.x + HALF > to.left && pos.x - HALF < to.right;
  }
  return false;
}

function steerOnto(to: Ledge, player: Player): Move {
  const mid = (to.left + to.right) / 2;
  return Math.abs(mid - player.pos.x) > 0.25 ? (Math.sign(mid - player.pos.x) as Move) : 0;
}

const towardOf = (from: Ledge, to: Ledge): -1 | 1 => (to.left + to.right < from.left + from.right ? -1 : 1);

const RUNNING_JUMP_HEADROOM = 0.5;
const PRESS_EARLY_BY = [0, 0.25, 0.5];

/**
 * A full running jump: start from the far end of `from`, run at it, press jump
 * as the body centre reaches the edge or up to half a tile early, hold it,
 * keep running until the body is over `to`, then steer onto it. With `hop` the
 * press lasts one step, the shortest jump. Reports how many press points land
 * out of PRESS_EARLY_BY, with RUNNING_JUMP_HEADROOM of head room.
 */
function runningJumpLandings(from: Ledge, to: Ledge, hold: 'full' | 'hop'): number {
  const toward = towardOf(from, to);
  const start = toward === 1 ? from.left + HALF : from.right - HALF;
  const edge = toward === 1 ? from.right : from.left;
  const nearSide = toward === 1 ? to.left + HALF : to.right - HALF;
  return PRESS_EARLY_BY.filter((early) => {
    let pressedAt = -1;
    return lands(from, to, start, (step, player) => {
      const atEdge = toward * (player.pos.x - (edge - toward * early)) >= 0;
      if (pressedAt < 0 && atEdge && player.mode.kind === 'grounded') pressedAt = step;
      const jumping = pressedAt >= 0;
      const overTarget = toward * (player.pos.x - nearSide) >= 0;
      return {
        move: jumping && overTarget ? steerOnto(to, player) : toward,
        jumpHeld: jumping && (hold === 'full' || step === pressedAt),
        jumpPressed: step === pressedAt,
      };
    }, RUNNING_JUMP_HEADROOM);
  }).length;
}

/**
 * Any one held jump: stand anywhere on `from`, jump straight up or after a
 * short run toward `to`, and steer onto it at once or after rising a while.
 * The staircase and corner ledges overlap the one below, so their jumps go up
 * beside the ledge and then over it.
 */
function anyJumpLands(from: Ledge, to: Ledge): boolean {
  const toward = towardOf(from, to);
  for (let x = from.left + HALF; x <= from.right - HALF; x += 0.5) {
    for (const runUp of [0, 6, 12, 24]) {
      for (const delay of [0, 10, 20, 30, 40, 50]) {
        let airSteps = 0;
        const policy: Policy = (step, player) => {
          if (player.mode.kind !== 'grounded') airSteps++;
          const move = step < runUp ? toward : airSteps < delay ? 0 : steerOnto(to, player);
          return { move, jumpHeld: step >= runUp, jumpPressed: step === runUp };
        };
        if (lands(from, to, x, policy)) return true;
      }
    }
  }
  return false;
}

const stepsOf = (band: Band) => {
  const jumps = band.shaft ? band.route.slice(0, 2) : band.route;
  return jumps.slice(1).map((to, i) => ({ from: jumps[i]!, to, label: `${band.name} step ${i}` }));
};

describe('test tower', () => {
  it('is an 18 wide, 250 tall chunk that spawns on the floor', () => {
    expect(TEST_TOWER.width).toBe(18);
    expect(level.height).toBe(250);
    expect(level.spawn).toEqual({ x: 8.5, y: 2 });
    expect(solidAt(8.5, 1.5)).toBe(true);
  });

  it('leaves the spawn column clear for a full jump', () => {
    const { x, y } = level.spawn;
    const reachTop = y + fullApex + PLAYER_BODY.height;
    const blocking = level.solids.filter(
      (r) => r.left < x + PLAYER_BODY.halfWidth && r.right > x - PLAYER_BODY.halfWidth && r.top > y && r.bottom < reachTop,
    );
    expect(blocking).toEqual([]);
  });

  it('puts every route ledge on solid tiles with room to stand', () => {
    for (const band of TEST_TOWER_BANDS) {
      for (const ledge of band.route) expect(standable(ledge), `${band.name} ${JSON.stringify(ledge)}`).toBe(true);
    }
  });

  it('chains each band onto the one below it and ends on the top row', () => {
    TEST_TOWER_BANDS.forEach((band, i) => {
      const below = TEST_TOWER_BANDS[i - 1];
      if (below) expect(band.route[0]).toEqual(below.route.at(-1));
    });
    expect(TEST_TOWER_BANDS.at(-1)?.route.at(-1)?.top).toBe(level.height);
  });

  for (const band of TEST_TOWER_BANDS) {
    it(`keeps every ${band.name} step inside the derived apex and reach`, () => {
      const jumps = band.shaft ? band.route.slice(0, 2) : band.route;
      jumps.slice(1).forEach((next, i) => {
        const from = jumps[i]!;
        const rise = next.top - from.top;
        const gap = horizontalGap(from, next);
        const label = `${band.name} step ${i}: rise ${rise}, gap ${gap}`;
        expect(rise, label).toBeLessThanOrEqual(fullApex * MARGIN);
        expect(gap, label).toBeLessThanOrEqual(reach(T.jumpVelocity, Math.max(0, rise)) * MARGIN);
      });
    });
  }

  for (const band of TEST_TOWER_BANDS) {
    it(`clears every ${band.name} step with one jump, head room included`, () => {
      const misses = stepsOf(band).filter(({ from, to }) => !anyJumpLands(from, to));
      expect(misses.map((m) => m.label)).toEqual([]);
    });
  }

  it('clears every gap step with a full running jump, pressed up to half a tile early, and not with a hop', () => {
    const gaps = TEST_TOWER_BANDS.find((b) => b.name === 'gaps')!;
    const misses = stepsOf(gaps).flatMap(({ from, to, label }) => {
      const full = runningJumpLandings(from, to, 'full');
      const hop = runningJumpLandings(from, to, 'hop');
      return full === PRESS_EARLY_BY.length && hop === 0 ? [] : [`${label} ${JSON.stringify([from, to])}: full ${full}, hop ${hop}`];
    });
    expect(misses).toEqual([]);
  });

  it('puts no standing room in the gaps band off its route, so no ledge is a dead end', () => {
    const gaps = TEST_TOWER_BANDS.find((b) => b.name === 'gaps')!;
    const first = gaps.route[0]!.top;
    const last = gaps.route.at(-1)!.top;
    for (let top = first + 1; top <= last; top++) {
      for (let x = 1; x < TEST_TOWER.width - 1; x++) {
        if (!solidAt(x + 0.5, top - 0.5) || solidAt(x + 0.5, top + 0.5)) continue;
        const onRoute = gaps.route.some((l) => l.top === top && l.left <= x && x < l.right);
        expect(onRoute, `surface at column ${x}, height ${top}`).toBe(true);
      }
    }
  });

  it('abuts every corner ledge against the one below so the head clips its corner', () => {
    const corner = TEST_TOWER_BANDS.find((b) => b.name === 'corner')!;
    corner.route.slice(1).forEach((next, i) => {
      const from = corner.route[i]!;
      expect(horizontalGap(from, next), `corner step ${i}`).toBe(0);
      expect(next.left === from.right || next.right === from.left || i === 0, `corner step ${i}`).toBe(true);
    });
  });

  it('lets a wall jump cross the shaft before it peaks', () => {
    const shaft = TEST_TOWER_BANDS.find((b) => b.name === 'shaft')!.shaft!;
    const clearance = shaft.interiorRight - shaft.interiorLeft - BODY_WIDTH;
    const toApex = T.wallJumpVelocityY / T.gravity;
    expect(clearance / T.wallJumpVelocityX).toBeLessThanOrEqual(toApex * MARGIN);
    for (const y of [shaft.wallBottom, shaft.wallTop - 1]) {
      expect(solidAt(shaft.interiorLeft - 0.5, y + 0.5)).toBe(true);
      expect(solidAt(shaft.interiorRight + 0.5, y + 0.5)).toBe(true);
      expect(solidAt(shaft.interiorLeft + 0.5, y + 0.5)).toBe(false);
    }
  });
});
