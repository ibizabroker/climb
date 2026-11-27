import { describe, expect, it } from 'vitest';
import { CLEAR, FADE_IN_STEPS, FADE_OUT_STEPS, fadeOpacity, stepFade, type Fade } from './respawn';

function run(steps: number, dead: boolean, from: Fade = CLEAR) {
  let fade = from;
  const respawnAt: number[] = [];
  for (let i = 0; i < steps; i++) {
    const next = stepFade(fade, dead);
    fade = next.fade;
    if (next.respawn) respawnAt.push(i + 1);
  }
  return { fade, respawnAt };
}

describe('stepFade', () => {
  it('stays clear while the player is alive', () => {
    expect(run(1000, false).fade).toEqual(CLEAR);
  });

  it('respawns once, 400 ms after the death, with the screen black', () => {
    const { respawnAt } = run(FADE_OUT_STEPS + 20, true);
    expect(respawnAt).toEqual([FADE_OUT_STEPS + 1]);
    expect(FADE_OUT_STEPS).toBe(48);
  });

  it('rises to full black, then returns to clear', () => {
    const atBlack = run(FADE_OUT_STEPS, true).fade;
    expect(fadeOpacity(atBlack)).toBe(1);
    const afterRespawn = run(1, true, atBlack).fade;
    expect(afterRespawn.phase).toBe('in');
    expect(run(FADE_IN_STEPS, false, afterRespawn).fade).toEqual(CLEAR);
    expect(fadeOpacity(CLEAR)).toBe(0);
  });
});
