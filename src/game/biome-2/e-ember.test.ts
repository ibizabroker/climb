import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseReplay } from '../../debug/replay-json';
import { loadWorld } from '../../level/worlds';
import { runEvents } from '../../sim/events';
import { playReplay } from '../../sim/replay';
import { startRun } from '../../sim/run-types';
import { sparkCount } from '../../sim/sparks';
import { worldNamed } from '../worlds';

const world = loadWorld('biome-2');
const section = world.entities.sections.find((s) => s.id === '2e-ember')!;
const ours = <T extends { readonly id: string }>(list: readonly T[]) => list.filter((e) => e.id.startsWith('2e-ember:'));
const inSection = <T extends { readonly pos: { readonly y: number } }>(list: readonly T[]) =>
  list.filter((e) => e.pos.y >= section.bottom && e.pos.y < section.top);
/** The last ledge on the left, a seam row of the section's top, where the gate stands. */
const GATE_LEDGE = 899;
/** The keys the main route drinks, one per room: the swap Wisp, Feather into the headwind, Lumen's ladder, Wisp past the lid, Wisp past the bar, the finale's Feather. */
const KEYS = ['wisp', 'feather', 'lumen', 'wisp', 'wisp', 'feather'];

/** Plays the replay `name`, carrying `sparks` from its start when given. */
function play(name: string, sparks = 0) {
  const parsed = parseReplay(readFileSync(`scripts/replays/${name}.json`, 'utf8'), worldNamed).replay;
  const replay = parsed.start.mode === 'normal' ? { ...parsed, start: { ...parsed.start, sparks: sparkCount(sparks) } } : parsed;
  const trace = playReplay(replay, world);
  const runs = [startRun(world, replay.start), ...trace];
  const events = trace.flatMap((run, i) => runEvents(runs[i]!, run, world));
  return { replay, trace, events, end: trace.at(-1)! };
}

type Events = ReturnType<typeof play>['events'];
const kindled = (events: Events) => events.flatMap((e) => (e.kind === 'lanternKindled' ? [world.entities.lanterns[e.lantern]!.base.y] : []));
const potionsTaken = (events: Events) => events.flatMap((e) => (e.kind === 'potionTaken' ? [e.potion] : []));

describe('2e-ember, the amber climb', () => {
  it('has fixed lanterns at 722, 794 and 858, with a socket off the way between each pair', () => {
    expect(ours(world.entities.lanterns).map((l) => [l.id, l.base.y, l.dormant])).toEqual([
      ['2e-ember:0', 722, false],
      ['2e-ember:1', 734, true],
      ['2e-ember:2', 794, false],
      ['2e-ember:3', 830, true],
      ['2e-ember:4', 858, false],
    ]);
  });

  it('puts one spark on the main line for its two sockets, and two seeds', () => {
    expect(ours(world.entities.sparks).map((s) => s.pos.y)).toEqual([734.5]);
    expect(ours(world.entities.seeds)).toHaveLength(2);
  });

  it('holds six keys, at most one per 30 tiles, and two decoys: a Feather on the Lumen ladder and a Lumen on the finale ledge', () => {
    expect(inSection(world.entities.potions).map((p) => [p.kind, p.pos.y])).toEqual([
      ['wisp', 726.5],
      ['feather', 746.5],
      ['lumen', 748.5],
      ['feather', 755.5],
      ['wisp', 769.5],
      ['wisp', 800.5],
      ['feather', 840.5],
      ['lumen', 848.5],
    ]);
    expect(KEYS.length).toBeLessThanOrEqual((section.top - section.bottom) / 30);
  });

  it('ends at the gate to Biome 3, the only one in the biome, and keeps the crown for Biome 3', () => {
    const gates = world.entities.shrines.filter((s) => s.kind === 'crown');
    expect(gates.map((s) => s.base)).toEqual([{ x: 3.5, y: GATE_LEDGE }]);
  });

  for (const name of ['biome-2-e-ember-clear', 'biome-2-e-ember-secrets']) {
    it(`${name} starts at the entry lantern with the dash and the glide, and walks through the gate with no death`, () => {
      const { replay, trace, events, end } = play(name);
      expect(replay.start).toMatchObject({ mode: 'normal', powers: { dash: true, glide: true } });
      expect(events.filter((e) => e.kind === 'died')).toEqual([]);
      expect(trace.every((run) => run.player.pos.y >= section.bottom)).toBe(true);
      expect(end.player.pos.y).toBe(GATE_LEDGE);
      expect(end.finishedAt).not.toBeNull();
    });
  }

  it('drinks only the keys on the clear replay, carries the spark past the socket at 734 and lights the one at 830', () => {
    const { events } = play('biome-2-e-ember-clear');
    expect(potionsTaken(events)).toEqual(KEYS);
    expect(events.filter((e) => e.kind === 'sparkTaken')).toHaveLength(1);
    expect(kindled(events)).toEqual([830]);
    expect(events.some((e) => e.kind === 'seedTaken')).toBe(false);
  });

  it('lets a spark carried in from 2d-gills pass the socket at 734 on the main route and light the one at 830', () => {
    const { events } = play('biome-2-e-ember-clear', 1);
    expect(events.filter((e) => e.kind === 'sparkTaken')).toEqual([]);
    expect(kindled(events)).toEqual([830]);
  });

  it('lights the socket at 734 on the secrets replay instead, and takes both seeds with the same keys', () => {
    const { events } = play('biome-2-e-ember-secrets');
    expect(kindled(events)).toEqual([734]);
    const seeds = events.flatMap((e) => (e.kind === 'seedTaken' ? [world.entities.seeds[e.seed]!.id] : []));
    expect(seeds.sort()).toEqual(ours(world.entities.seeds).map((s) => s.id).sort());
    expect(potionsTaken(events)).toEqual(KEYS);
  });

});
