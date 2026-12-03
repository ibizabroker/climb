import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseReplay } from '../debug/replay-json';
import { playReplay } from '../sim/replay';
import { loadWorld } from '../level/worlds';

const world = loadWorld('biome-1');
const section = world.entities.sections.find((s) => s.id === 'a-floor')!;
const seeds = world.entities.seeds.filter((seed) => seed.pos.y < section.top);

function play(name: string) {
  const { replay } = parseReplay(readFileSync(`scripts/replays/${name}.json`, 'utf8'), () => world);
  return { replay, trace: playReplay(replay, world) };
}

describe.each(['biome-1-a-floor-clear', 'biome-1-a-floor-secrets'])('%s', (name) => {
  const { replay, trace } = play(name);
  const end = trace.at(-1)!;

  it('starts at the entry lantern with no powers', () => {
    expect(replay.start).toMatchObject({ mode: 'normal', checkpoint: world.entities.lanterns.find((l) => l.id === 'a-floor:0')!.index, powers: { dash: false, glide: false } });
  });

  it('finishes standing on the section top with no death', () => {
    expect(end.player.mode.kind).toBe('grounded');
    expect(end.player.pos.y).toBe(section.top);
    expect(trace.every((run) => run.player.mode.kind !== 'dead')).toBe(true);
  });

  it('lights every lantern of the section on the way', () => {
    const lanterns = world.entities.lanterns.filter((l) => l.base.y < section.top);
    expect(end.mode === 'normal' && lanterns.every((l) => end.lit[l.index])).toBe(true);
  });
});

describe('the section', () => {
  it('has two seeds, both taken by the secrets replay and neither by the clear', () => {
    expect(seeds).toHaveLength(2);
    const taken = (name: string) => seeds.filter((seed) => play(name).trace.at(-1)!.taken[seed.index]);
    expect(taken('biome-1-a-floor-secrets')).toEqual(seeds);
    expect(taken('biome-1-a-floor-clear')).toEqual([]);
  });
});
