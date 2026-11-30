import { describe, expect, it } from 'vitest';
import { PLAYER_BODY } from '../sim/player';
import type { Player, PlayerMode } from '../sim/types';
import { createWake } from './wake';

const at = (mode: PlayerMode): Player => ({ pos: { x: 4, y: 2 }, vel: { x: 0, y: 0 }, mode });
const DASH: PlayerMode = { kind: 'dash', side: 1, steps: 21, sinceGround: 0, bufferedJump: null, fallFrom: 2 };
const airborne = (via: 'jump' | 'drop' | 'ledge'): PlayerMode => ({ kind: 'airborne', origin: { via }, steps: 0, bufferedJump: null, fallFrom: 2 });

/** The strengths of the marks one step leaves, past the plain trail. */
function flares(previous: PlayerMode, current: PlayerMode): number[] {
  const wake = createWake(PLAYER_BODY);
  wake.step(at(previous), at(current), 1);
  return wake.marks.value.map((mark) => mark.w).filter((strength) => strength > 1);
}

describe('createWake', () => {
  it('flares on a landing and a takeoff', () => {
    expect(flares(airborne('drop'), { kind: 'grounded' })).toHaveLength(1);
    expect(flares({ kind: 'grounded' }, airborne('ledge'))).toHaveLength(1);
  });

  it('does not flare where a dash ends on the floor or in the air', () => {
    expect(flares(DASH, { kind: 'grounded' })).toEqual([]);
    expect(flares(DASH, airborne('ledge'))).toEqual([]);
    expect(flares(DASH, airborne('drop'))).toEqual([]);
  });

  it('flares when a jump launches out of a dash', () => {
    expect(flares(DASH, airborne('jump'))).toHaveLength(1);
  });
});
