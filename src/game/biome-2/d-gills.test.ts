import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseReplay } from '../../debug/replay-json';
import { loadWorld } from '../../level/worlds';
import { runEvents } from '../../sim/events';
import { playReplay } from '../../sim/replay';
import { startRun } from '../../sim/run-types';
import { worldNamed } from '../worlds';

const world = loadWorld('biome-2');
const section = world.entities.sections.find((s) => s.id === '2d-gills')!;
const ours = <T extends { readonly id: string }>(list: readonly T[]) => list.filter((e) => e.id.startsWith('2d-gills:'));
const inSection = <T extends { readonly pos: { readonly y: number } }>(list: readonly T[]) =>
  list.filter((e) => e.pos.y >= section.bottom && e.pos.y < section.top);
/** The last ledge on the left, a seam row of the section's top. */
const TOP_LEDGE = 719;
/** The keys the main route drinks, one room each: Wisp, Feather, Lumen then Wisp, Lumen then Feather. */
const CLEAR_POTIONS = ['wisp', 'feather', 'lumen', 'wisp', 'lumen', 'feather'];
/** The sockets, each a step off the way on. */
const SOCKETS = [548, 612, 667];

function play(name: string) {
  const { replay } = parseReplay(readFileSync(`scripts/replays/${name}.json`, 'utf8'), worldNamed);
  const trace = playReplay(replay, world);
  const runs = [startRun(world, replay.start), ...trace];
  const events = trace.flatMap((run, i) => runEvents(runs[i]!, run, world));
  return { replay, trace, events, end: trace.at(-1)! };
}

type Events = ReturnType<typeof play>['events'];
const kindled = (events: Events) => events.flatMap((e) => (e.kind === 'lanternKindled' ? [world.entities.lanterns[e.lantern]!.base.y] : []));
const potionsTaken = (events: Events) => events.flatMap((e) => (e.kind === 'potionTaken' ? [e.potion] : []));
const count = (events: Events, kind: Events[number]['kind']) => events.filter((e) => e.kind === kind).length;

describe('2d-gills, the gills', () => {
  it('has fixed lanterns at 522, 588 and 639, and a socket a step off the way between each pair and above the last', () => {
    expect(ours(world.entities.lanterns).map((l) => [l.base.y, l.dormant])).toEqual([
      [522, false],
      [548, true],
      [588, false],
      [612, true],
      [639, false],
      [667, true],
    ]);
  });

  it('has six keys, two decoys, two sparks and two seeds', () => {
    expect(inSection(world.entities.potions).map((p) => p.kind)).toEqual(['wisp', 'feather', 'lumen', 'ember', 'wisp', 'lumen', 'wisp', 'feather']);
    expect(ours(world.entities.sparks)).toHaveLength(2);
    expect(ours(world.entities.seeds)).toHaveLength(2);
  });

  for (const name of ['biome-2-d-gills-clear', 'biome-2-d-gills-secrets']) {
    it(`${name} starts at the entry lantern with the dash and the glide and ends on the top ledge, with no death`, () => {
      const { replay, trace, events, end } = play(name);
      expect(replay.start).toMatchObject({ mode: 'normal', powers: { dash: true, glide: true } });
      expect(count(events, 'died')).toBe(0);
      expect(trace.every((run) => run.player.pos.y >= section.bottom && run.player.pos.y < section.top)).toBe(true);
      expect(end.player.mode.kind).toBe('grounded');
      expect(end.player.pos.y).toBe(TOP_LEDGE);
    });
  }

  it('drinks the six keys on the main route and carries its one spark past every socket', () => {
    const { events, end } = play('biome-2-d-gills-clear');
    expect(potionsTaken(events)).toEqual(CLEAR_POTIONS);
    expect(count(events, 'sparkTaken')).toBe(1);
    expect(kindled(events)).toEqual([]);
    expect(end).toMatchObject({ mode: 'normal', sparks: 1 });
    expect(count(events, 'seedTaken')).toBe(0);
  });

  it('kindles the first socket with the first spark, then carries the second past the middle socket to the last', () => {
    const { events } = play('biome-2-d-gills-secrets');
    expect(potionsTaken(events)).toEqual(CLEAR_POTIONS);
    expect(count(events, 'sparkTaken')).toBe(2);
    expect(kindled(events)).toEqual([SOCKETS[0], SOCKETS[2]]);
    expect(count(events, 'seedTaken')).toBe(2);
  });
});
