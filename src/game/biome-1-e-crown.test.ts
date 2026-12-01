import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseReplay } from '../debug/replay-json';
import { worldNamed } from './worlds';
import { runEvents } from '../sim/events';
import { playReplay } from '../sim/replay';
import { startRun } from '../sim/run-types';
import { loadWorld } from '../level/worlds';

const world = loadWorld('biome-1');
const section = world.entities.sections.find((s) => s.id === 'e-crown')!;
const ours = <T extends { readonly id: string }>(list: readonly T[]) => list.filter((e) => e.id.startsWith('e-crown:'));
const crown = world.entities.shrines.find((s) => s.kind === 'crown')!;

function play(name: string) {
  const { replay } = parseReplay(readFileSync(`scripts/replays/${name}.json`, 'utf8'), worldNamed);
  const trace = playReplay(replay, world);
  const runs = [startRun(world, replay.start), ...trace];
  const events = trace.flatMap((run, i) => runEvents(runs[i]!, run, world));
  return { replay, trace, events, end: trace.at(-1)! };
}

describe('e-crown, the gauntlet and the crown', () => {
  it('keeps the placeholder lantern ids: the gauntlet base, its middle, and the crown', () => {
    expect(ours(world.entities.lanterns).map((l) => l.id)).toEqual(['e-crown:0', 'e-crown:1', 'e-crown:2']);
    const [base, middle, top] = ours(world.entities.lanterns).map((l) => l.base.y);
    expect(base! - section.bottom).toBeLessThan(5);
    expect(middle! - base!).toBeGreaterThan(40);
    expect(section.top - top!).toBeGreaterThan(20);
  });

  it('puts the crown shrine near the top and two seeds in the section', () => {
    expect(crown.base.y).toBeGreaterThan(section.top - 5);
    expect(ours(world.entities.seeds)).toHaveLength(2);
  });

  for (const name of ['biome-1-e-crown-clear', 'biome-1-e-crown-secrets']) {
    it(`${name} starts at the entry lantern with the dash and ends grounded at the crown with no death`, () => {
      const { replay, trace, events, end } = play(name);
      expect(replay.start).toMatchObject({ mode: 'normal', checkpoint: world.entities.lanterns.find((l) => l.id === 'e-crown:0')!.index, powers: { dash: true } });
      expect(events.filter((e) => e.kind === 'died')).toEqual([]);
      expect(trace.every((run) => run.player.pos.y >= section.bottom)).toBe(true);
      expect(events.filter((e) => e.kind === 'biomeFinished')).toHaveLength(1);
      expect(end.player.mode.kind).toBe('grounded');
      expect(end.player.pos.y).toBe(crown.base.y);
    });
  }

  it('takes no potion and no seed on the clear, and dashes', () => {
    const { events } = play('biome-1-e-crown-clear');
    expect(events.filter((e) => e.kind === 'potionTaken' || e.kind === 'seedTaken')).toEqual([]);
    expect(events.some((e) => e.kind === 'dashed')).toBe(true);
  });

  it('takes a potion before each seed of the section on the secrets replay', () => {
    const { events } = play('biome-1-e-crown-secrets');
    const picks = events.filter((e) => e.kind === 'potionTaken' || e.kind === 'seedTaken').map((e) => e.kind);
    expect(picks).toEqual(['potionTaken', 'seedTaken', 'potionTaken', 'seedTaken']);
    const seeds = events.filter((e) => e.kind === 'seedTaken').map((e) => world.entities.seeds[e.seed]!.id);
    expect(seeds.sort()).toEqual(ours(world.entities.seeds).map((s) => s.id).sort());
  });
});
