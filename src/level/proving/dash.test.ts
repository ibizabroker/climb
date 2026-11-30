import { describe, expect, it } from 'vitest';
import { spawnPlayer, stepPlayer } from '../../sim/player';
import { DEFAULT_TUNING } from '../../sim/tuning';
import { IDLE_FRAME, type InputFrame, type Player } from '../../sim/types';
import { worldOf, type World } from '../../sim/world';
import { loadWorld } from '../worlds';
import { PROVING_DASH } from './dash';

const world = loadWorld('proving-dash');
const FAR_LEDGE = { left: 14, top: 6 };
const PIT_FLOOR_Y = 1;
const GAP_LEFT = 6;
const GAP_RIGHT = 14;

const frame = (move: -1 | 0 | 1, jumpHeld: boolean, jumpPressed: boolean): InputFrame => ({ ...IDLE_FRAME, move, jumpHeld, jumpPressed });

/** Every jump-only script of run-up, optional walk off the edge, jump press, hold length, and mid-air steering. */
function* scripts(): Generator<InputFrame[]> {
  for (const runUp of [0, 10, 25, 40]) {
    for (const wait of [0, 1, 3, 5, 6, 8, 12]) {
      for (const hold of [0, 5, 10, 15, 20, 30, 60]) {
        for (const air of [1, 0] as const) {
          const frames: InputFrame[] = [];
          for (let i = 0; i < runUp + wait; i++) frames.push(frame(1, false, false));
          frames.push(frame(1, true, true));
          for (let i = 0; i < hold; i++) frames.push(frame(air, true, false));
          for (let i = 0; i < 240; i++) frames.push(frame(1, false, false));
          yield frames;
        }
      }
    }
  }
}

function reachesFarLedge(start: Player, frames: readonly InputFrame[], level: World = world, ledgeTop: number = FAR_LEDGE.top): boolean {
  let player = start;
  for (const f of frames) {
    player = stepPlayer(player, f, level, DEFAULT_TUNING);
    if (player.mode.kind === 'dead') return false;
    if (player.mode.kind === 'grounded' && player.pos.x >= FAR_LEDGE.left && player.pos.y >= ledgeTop) return true;
  }
  return false;
}

describe('proving-dash', () => {
  const ledge = spawnPlayer(world);
  const pit = (x: number): Player => ({ ...ledge, pos: { x, y: PIT_FLOOR_Y }, vel: { x: 0, y: 0 }, mode: { kind: 'grounded' } });

  it('has a pit deeper than a jump is high and within the fall limit', () => {
    expect(ledge.pos.y - PIT_FLOOR_Y).toBeGreaterThanOrEqual(5);
    expect(ledge.pos.y - PIT_FLOOR_Y).toBeLessThan(world.fallLimit);
  });

  it('detects a crossing, shown by the old 3-deep pit that a jump from its floor does cross', () => {
    const shallow = worldOf({ ...PROVING_DASH, rows: PROVING_DASH.rows.filter((_, i) => i !== 16 && i !== 17) });
    const start: Player = { ...spawnPlayer(shallow), pos: { x: 9, y: PIT_FLOOR_Y }, mode: { kind: 'grounded' } };
    expect([...scripts()].some((frames) => reachesFarLedge(start, frames, shallow, 4))).toBe(true);
  });

  it('cannot be crossed by any jump-only script from the ledge, running off it with coyote included', () => {
    let tried = 0;
    for (const frames of scripts()) {
      tried++;
      expect(reachesFarLedge(ledge, frames)).toBe(false);
    }
    expect(tried).toBeGreaterThan(300);
  });

  it('cannot be crossed by any jump-only script from the pit floor', () => {
    for (let x = GAP_LEFT + 0.5; x <= GAP_RIGHT - 0.5; x += 1) {
      for (const frames of scripts()) expect(reachesFarLedge(pit(x), frames)).toBe(false);
    }
  });
});
