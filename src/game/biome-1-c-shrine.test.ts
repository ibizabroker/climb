import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseReplay } from '../debug/replay-json';
import { POWER_SHRINE_REACH } from '../sim/dash';
import { stepRun } from '../sim/run';
import { startRun, type RunState } from '../sim/run-types';
import { script } from '../sim/testkit';
import { touchesReach } from '../sim/triggers';
import { DEFAULT_TUNING } from '../sim/tuning';
import { playReplay } from '../sim/replay';
import { loadWorld } from '../level/worlds';
import { worldNamed } from './worlds';

const SECTION_TOP = 400;
const world = loadWorld('biome-1');
const lantern = (id: string) => world.entities.lanterns.find((l) => l.id === id)!;
const sectionSeeds = world.entities.seeds.filter((seed) => seed.id.startsWith('c-shrine:'));
const shrine = world.entities.shrines.find((s) => s.kind === 'power')!;

describe.each(['clear', 'secrets'])('scripts/replays/biome-1-c-shrine-%s.json', (kind) => {
  const { replay } = parseReplay(readFileSync(`scripts/replays/biome-1-c-shrine-${kind}.json`, 'utf8'), worldNamed);
  const trace = playReplay(replay, world);
  const last = trace.at(-1)!;

  it('starts at the entry lantern without the dash', () => {
    expect(replay.start).toMatchObject({ mode: 'normal', checkpoint: lantern('c-shrine:0').index, powers: { dash: false, glide: false } });
  });

  it('ends grounded on the section top with no death', () => {
    expect(last.player.mode.kind).toBe('grounded');
    expect(last.player.pos.y).toBe(SECTION_TOP);
    expect(trace.every((run) => run.phase.kind === 'playing' && run.player.mode.kind !== 'dead')).toBe(true);
  });

  it('earns the dash at the shrine and dashes only after it', () => {
    const unlocked = trace.findIndex((run) => run.powers.dash);
    const firstDash = trace.findIndex((run) => run.player.mode.kind === 'dash');
    expect(touchesReach(trace[unlocked]!.player, shrine.base, POWER_SHRINE_REACH)).toBe(true);
    expect(trace[unlocked]!.player.pos.y).toBe(shrine.base.y);
    expect(firstDash).toBeGreaterThan(unlocked);
  });

  it(kind === 'secrets' ? 'takes every seed of the section' : 'takes no seed', () => {
    const taken = sectionSeeds.map((seed) => last.taken[seed.index]);
    expect(taken.every((t) => t === (kind === 'secrets'))).toBe(true);
  });
});

describe('the seed under the shrine', () => {
  const seed = sectionSeeds.find((s) => s.pos.y < shrine.base.y)!;

  const start = startRun(world, { mode: 'normal', checkpoint: lantern('c-shrine:1').index, powers: { dash: false, glide: false }, taken: [] });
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
