import { describe, expect, it } from 'vitest';
import { createAnimator } from '../../rig/animator';
import type { Sickness } from '../../sim/run-types';
import { DEFAULT_TUNING } from '../../sim/tuning';
import type { Player } from '../../sim/types';
import { createTrail } from '../ending';

const crown = { x: 9.5, y: 17 };
const grounded = (x: number, y = crown.y): Player => ({ pos: { x, y }, vel: { x: 0, y: 0 }, mode: { kind: 'grounded' } });
const flying = (x: number, y: number): Player => ({ ...grounded(x, y), mode: { kind: 'airborne', origin: { via: 'drop' }, steps: 1, bufferedJump: null, fallFrom: y } });
const pose = createAnimator(1, flying(3, 14), DEFAULT_TUNING).pose();

describe('how the shadow comes to the crown', () => {
  /** Walks `way` and touches the crown at its end, with the whole of it still before the shadow. */
  const entrance = (...way: Player[]) => {
    const trail = createTrail(crown);
    way.slice(1).forEach((player, i) => trail.step(way[i] ?? player, player, pose));
    const sick: Sickness = { path: way.slice(1).map(({ pos }) => pos), woken: [] as never };
    return trail.entrance(sick);
  };

  it('comes up the way Umbo came, from where it is', () => {
    const below = flying(3, 14);
    const { climb, stand } = entrance(grounded(2, 12), below, grounded(5.2), grounded(6), grounded(8.5));
    expect([climb.map((step) => step.pos), stand]).toEqual([[below.pos], 5.2]);
  });

  it('drops to the ledge beside him when he touches the crown from the air', () => {
    const way = [flying(3, 14), flying(5, 17.5), flying(8, 18.5)];
    const { climb, stand } = entrance(grounded(2, 12), ...way, flying(9.2, 17.7));
    expect([climb.slice(0, 3).map((step) => step.pos), stand]).toEqual([way.map(({ pos }) => pos), 8]);
    expect(climb.at(-1)!.pos.y - crown.y).toBeLessThan(0.2);
  });
});
