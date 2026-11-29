import { describe, expect, it } from 'vitest';
import { PLAYER_BODY } from '../sim/player';
import type { Player, PlayerMode } from '../sim/types';
import { momentOf } from './moments';

const at = (x: number, y: number, mode: PlayerMode): Player => ({ pos: { x, y }, vel: { x: 0, y: 0 }, mode });
const grounded: PlayerMode = { kind: 'grounded' };
const falling = (fallFrom: number, steps = 30): PlayerMode => ({ kind: 'airborne', origin: { via: 'ledge' }, steps, bufferedJump: null, fallFrom });

describe('momentOf', () => {
  it('lands with the height fallen from the top of the arc', () => {
    expect(momentOf(at(4, 10.2, falling(18)), at(4, 10, grounded), PLAYER_BODY)).toEqual({ kind: 'land', x: 4, y: 10, fall: 8 });
  });

  it('lands from a wall slide', () => {
    const slide: PlayerMode = { kind: 'wallSlide', side: 1, steps: 40, fallFrom: 12 };
    expect(momentOf(at(4, 10.1, slide), at(4, 10, grounded), PLAYER_BODY)).toMatchObject({ kind: 'land', fall: 2 });
  });

  it('jumps on the step the jump starts only', () => {
    const jump = (steps: number): PlayerMode => ({ kind: 'airborne', origin: { via: 'jump' }, steps, bufferedJump: null, fallFrom: 10 });
    expect(momentOf(at(4, 10, grounded), at(4, 10.1, jump(0)), PLAYER_BODY)).toEqual({ kind: 'jump', x: 4, y: 10.1 });
    expect(momentOf(at(4, 10.1, jump(0)), at(4, 10.2, jump(1)), PLAYER_BODY)).toBeNull();
  });

  it('kicks off the wall on the side it was on', () => {
    const slide: PlayerMode = { kind: 'wallSlide', side: -1, steps: 40, fallFrom: 12 };
    const kick: PlayerMode = { kind: 'airborne', origin: { via: 'wallJump', from: -1 }, steps: 0, bufferedJump: null, fallFrom: 12 };
    const moment = momentOf(at(4, 10, slide), at(4.1, 10.1, kick), PLAYER_BODY);
    expect(moment).toMatchObject({ kind: 'wallKick', side: -1 });
    expect(moment?.x).toBeLessThan(4.1);
  });

  it('makes nothing while walking off a ledge or standing', () => {
    expect(momentOf(at(4, 10, grounded), at(4.1, 10, falling(10, 0)), PLAYER_BODY)).toBeNull();
    expect(momentOf(at(4, 10, grounded), at(4, 10, grounded), PLAYER_BODY)).toBeNull();
  });
});
