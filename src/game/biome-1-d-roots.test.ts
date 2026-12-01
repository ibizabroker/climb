import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseReplay } from '../debug/replay-json';
import { playReplay } from '../sim/replay';
import type { RunState } from '../sim/run-types';
import { loadWorld } from '../level/worlds';
import { D_ROOTS } from '../level/biome-1/d-roots';

const world = loadWorld('biome-1');
const section = world.entities.sections.find((s) => s.id === D_ROOTS.id)!;
const entry = world.entities.lanterns.find((l) => l.id === `${D_ROOTS.id}:0`)!;
const seeds = world.entities.seeds.filter((s) => s.id.startsWith(`${D_ROOTS.id}:`));

function play(name: string) {
  const { replay } = parseReplay(readFileSync(`scripts/replays/${name}.json`, 'utf8'), () => world);
  return { replay, trace: playReplay(replay, world) };
}

function deaths(trace: readonly RunState[]): number {
  return trace.filter((run, i) => run.player.mode.kind === 'dead' && trace[i - 1]?.player.mode.kind !== 'dead').length;
}

describe.each(['biome-1-d-roots-clear', 'biome-1-d-roots-secrets'])('%s', { timeout: 60_000 }, (name) => {
  const { replay, trace } = play(name);
  const end = trace.at(-1)!;

  it('starts at the entry lantern with the dash the shrine below grants', () => {
    expect(replay.start).toMatchObject({ mode: 'normal', checkpoint: entry.index, powers: { dash: true } });
  });

  it('finishes standing at the top of the section with no deaths', () => {
    expect(deaths(trace)).toBe(0);
    expect(end.player.mode.kind).toBe('grounded');
    expect(end.player.pos.y).toBe(section.top - 1);
  });
});

describe('the upper roots', { timeout: 60_000 }, () => {
  it('hold three seeds', () => {
    expect(seeds).toHaveLength(3);
  });

  it('climb the main route without a potion', () => {
    const { trace } = play('biome-1-d-roots-clear');
    expect(trace.every((run) => run.potion === null)).toBe(true);
  });

  it('give every seed to the secrets replay, each after the potion that opens its route', () => {
    const { trace } = play('biome-1-d-roots-secrets');
    const potionBefore = seeds.map((seed) => {
      const at = trace.findIndex((run) => run.taken[seed.index]);
      return at < 0 ? 'never taken' : trace.slice(0, at).reverse().find((run) => run.potion)?.potion?.kind;
    });
    expect(potionBefore).toEqual(['ember', 'wisp', 'lumen']);
  });
});
