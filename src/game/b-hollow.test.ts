import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseReplay } from '../debug/replay-json';
import { runEvents } from '../sim/events';
import { playReplay } from '../sim/replay';
import { startRun } from '../sim/run-types';
import { loadWorld } from '../level/worlds';

const world = loadWorld('biome-1');
const section = world.entities.sections.find((s) => s.id === 'b-hollow')!;
const seeds = world.entities.seeds.filter((s) => s.pos.y >= section.bottom && s.pos.y < section.top);
const SEAM_LEDGE_TOP = section.top - 2;

function play(name: string) {
  const { replay } = parseReplay(readFileSync(`scripts/replays/${name}.json`, 'utf8'), () => world);
  const trace = playReplay(replay, world);
  const events = trace.flatMap((run, i) => runEvents(trace[i - 1] ?? startRun(world, replay.start), run, world));
  return { replay, end: trace.at(-1)!, events };
}

describe.each(['biome-1-b-hollow-clear', 'biome-1-b-hollow-secrets'])('%s', (name) => {
  const { replay, end, events } = play(name);

  it('starts at the entry lantern with no powers', () => {
    expect(replay.start).toMatchObject({ mode: 'normal', checkpoint: world.entities.lanterns.find((l) => l.id === 'b-hollow:0')!.index, powers: { dash: false, glide: false } });
  });

  it('finishes grounded on the seam ledge at the section top, with zero deaths', () => {
    expect(end.player.mode.kind).toBe('grounded');
    expect(end.player.pos.y).toBe(SEAM_LEDGE_TOP);
    expect(events.filter((e) => e.kind === 'died')).toEqual([]);
  });

  it('lights the section’s second lantern on the way', () => {
    expect(end.mode === 'normal' && end.lit[world.entities.lanterns.find((l) => l.id === 'b-hollow:1')!.index]).toBe(true);
  });
});

describe('the hollow', () => {
  it('holds two seeds', () => {
    expect(seeds.map((s) => s.id)).toEqual(['b-hollow:0', 'b-hollow:1']);
  });

  it('is cleared on the main route without a potion or a seed', () => {
    const { events } = play('biome-1-b-hollow-clear');
    expect(events.filter((e) => e.kind === 'potionTaken' || e.kind === 'seedTaken')).toEqual([]);
  });

  it('gives every seed and the Feather to the secrets replay', () => {
    const { end, events } = play('biome-1-b-hollow-secrets');
    for (const seed of seeds) expect(end.taken[seed.index]).toBe(true);
    expect(events.some((e) => e.kind === 'potionTaken')).toBe(true);
  });
});
