import { describe, expect, it } from 'vitest';
import { loadWorld } from '../../src/level/worlds.ts';
import { isGliding } from '../../src/sim/glide.ts';
import { startAtLantern } from '../../src/sim/lanterns.ts';
import { NEW_CLIMB, startRun } from '../../src/sim/run-types.ts';
import { stepRun } from '../../src/sim/run.ts';
import { DEFAULT_TUNING } from '../../src/sim/tuning.ts';
import { createSearch } from './route-search.mjs';

const tuning = DEFAULT_TUNING;
const GLIDE = { dash: false, glide: true };
const glides = (start, frames, world) => {
  let run = start;
  return frames.some((f) => {
    const gliding = isGliding(run, f);
    run = stepRun(run, f, world, tuning);
    return gliding;
  });
};

describe('route search with the glide', { timeout: 120_000 }, () => {
  const world = loadWorld('proving-glide');
  const { solve } = createSearch({ world, tuning, stepRun });
  const FAR = { x: [14, 17], y: 3 };

  it('finds the hop over the open pit as a jump held into a glide, and finds none for a run without the power', () => {
    const start = startRun(world, { ...NEW_CLIMB, powers: GLIDE });
    const [hit] = solve(start, FAR, { depth: 2 });
    expect(hit?.run.player.pos.y).toBe(3);
    expect(glides(start, hit.frames, world)).toBe(true);
    const shrineless = { ...world, entities: { ...world.entities, shrines: [] } };
    expect(createSearch({ world: shrineless, tuning, stepRun }).solve(startRun(shrineless, NEW_CLIMB), FAR, { depth: 2 })).toEqual([]);
  });

  it("finds the Wisp tunnel's crossing: a glide, the air jump, and a second glide", () => {
    const start = startRun(world, startAtLantern(world, 'proving-glide:1'));
    const [hit] = solve(start, { x: [15, 17], y: 18 }, { depth: 3 });
    expect(hit?.run.player.pos.y).toBe(18);
    expect(hit.frames.filter((f) => f.jumpPressed).length).toBeGreaterThanOrEqual(2);
    expect(glides(start, hit.frames, world)).toBe(true);
  });
});
