import { describe, expect, it } from 'vitest';
import { stepRun } from '../sim/run';
import { startRun, type RunState } from '../sim/run-types';
import { script } from '../sim/testkit';
import { DEFAULT_TUNING } from '../sim/tuning';
import { loadWorld } from '../level/worlds';

const world = loadWorld('biome-1');
const lantern = (id: string) => world.entities.lanterns.find((l) => l.id === id)!;
const sectionSeeds = world.entities.seeds.filter((seed) => seed.id.startsWith('c-shrine:'));
const shrine = world.entities.shrines.find((s) => s.kind === 'power')!;

describe('the seed under the shrine', () => {
  const seed = sectionSeeds.find((s) => s.pos.y < shrine.base.y)!;

  const start = startRun(world, { mode: 'normal', checkpoint: lantern('c-shrine:1').index, powers: { dash: false, glide: false, sling: false }, taken: [] });
  const tryJumps = (from: RunState, dir: 1 | -1) => {
    let tried = 0;
    for (const runUp of [0, 6, 12, 18, 24, 30]) {
      for (const hold of [1, 4, 8, 14, 20, 40]) {
        for (const air of [dir, 0] as const) {
          let run = from;
          for (const frame of script({ steps: runUp, move: dir }, { steps: hold, move: air, jump: true }, { steps: 200, move: 1 })) {
            run = stepRun(run, frame, world, DEFAULT_TUNING);
            expect(run.taken[seed.index]).toBe(false);
          }
          tried++;
        }
      }
    }
    return tried;
  };

  it('is out of reach of every jump from the lantern ledge before the dash', () => {
    expect(tryJumps(start, 1)).toBe(72);
  });

  it('is out of reach of every jump off the ledge above it, turning back under it', () => {
    const onLedge: RunState = { ...start, player: { ...start.player, pos: { x: 5, y: 335 }, mode: { kind: 'grounded' } } };
    expect(tryJumps(onLedge, -1)).toBe(72);
  });
});
