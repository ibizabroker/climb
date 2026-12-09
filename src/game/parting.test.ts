import { expect, it } from 'vitest';
import { STEP_HZ, STEP_SECONDS, type Player } from '../sim/types';
import { castAt, PART, stepHero, stepShade } from './parting';
import { standing } from './scene';
import { SHADOW_DELAY } from '../sim/shadow';

it('the shadow jumps as late as it walks in play, and both are through the gate by the end, however Umbo came', () => {
  const gate = { x: 3.5, y: 10 };
  const above: Player = { pos: { x: 2.4, y: 12.8 }, vel: { x: -8, y: 6 }, mode: { kind: 'airborne', origin: { via: 'drop' }, steps: 1, bufferedJump: null, fallFrom: 12.8 } };
  for (const came of [standing({ x: 5, y: 10 }), above]) {
    let hero = came;
    let shade = standing(castAt(gate, 1));
    const jumps: number[][] = [[], []];
    for (let step = 1; step <= PART.end * STEP_HZ; step++) {
      const t = step * STEP_SECONDS;
      hero = stepHero(hero, t, gate, 1);
      shade = stepShade(shade, t, gate, 1);
      [hero, shade].forEach(({ mode }, i) => mode.kind === 'airborne' && mode.steps === 0 && jumps[i]!.push(step));
    }
    expect(jumps[0]).toHaveLength(1);
    expect(jumps[1]).toEqual([jumps[0]![0]! + SHADOW_DELAY]);
    expect([hero.pos, shade.pos]).toEqual([gate, gate]);
  }
});
