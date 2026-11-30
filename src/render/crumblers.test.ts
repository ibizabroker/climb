import { describe, expect, it } from 'vitest';
import { SHAKE_STEPS } from '../sim/crumble';
import { crumblerLook, FALL_SECONDS, RETURN_SECONDS } from './crumblers';

describe('crumblerLook', () => {
  it('seats a standing crumbler and a returned one once its fade is done', () => {
    expect(crumblerLook({ kind: 'standing' }, null, 1).seated).toBe(true);
    expect(crumblerLook({ kind: 'standing' }, RETURN_SECONDS, 1).seated).toBe(true);
  });

  it('fades a returned crumbler in from nothing', () => {
    const fading = [0, 0.1, 0.2, 0.3].map((age) => crumblerLook({ kind: 'standing' }, age, 1));
    expect(fading.every((look) => !look.seated)).toBe(true);
    expect(fading[0]!.opacity).toBe(0);
    expect(fading.map((look) => look.opacity)).toEqual([...fading.map((look) => look.opacity)].sort((a, b) => a - b));
  });

  it('shakes harder as the fall nears, and stays in place', () => {
    const reach = (steps: number) => Math.max(...Array.from({ length: 12 }, (_, i) => Math.abs(crumblerLook({ kind: 'shaking', steps: steps + i }, null, 1).x)));
    expect(reach(SHAKE_STEPS - 12)).toBeGreaterThan(reach(0));
    expect(crumblerLook({ kind: 'shaking', steps: 5 }, null, 1).opacity).toBe(1);
  });

  it('drops, tumbles toward its side, and fades out when gone', () => {
    const at = (seconds: number, side: 1 | -1 = 1) => crumblerLook({ kind: 'gone', steps: Math.round(seconds * 120) }, null, side);
    expect(at(0).y).toBeCloseTo(0);
    expect(at(0.5).y).toBeLessThan(at(0.2).y);
    expect(at(0.5).opacity).toBeLessThan(at(0.2).opacity);
    expect(at(FALL_SECONDS).opacity).toBe(0);
    expect(at(2).opacity).toBe(0);
    expect(at(0.5, 1).angle).toBeGreaterThan(0);
    expect(at(0.5, -1).angle).toBeLessThan(0);
  });
});
