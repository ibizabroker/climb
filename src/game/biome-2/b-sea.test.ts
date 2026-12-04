import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseReplay } from '../../debug/replay-json';
import { loadWorld } from '../../level/worlds';
import { runEvents } from '../../sim/events';
import { playReplay } from '../../sim/replay';
import { startRun } from '../../sim/run-types';
import { worldNamed } from '../worlds';

const world = loadWorld('biome-2');
const section = world.entities.sections.find((s) => s.id === '2b-sea')!;
const ours = <T extends { readonly id: string }>(list: readonly T[]) => list.filter((e) => e.id.startsWith('2b-sea:'));
const inSection = (y: number) => y >= section.bottom && y < section.top;
const lantern = (id: string) => world.entities.lanterns.find((l) => l.id === id)!;
/** The pods each room's key is, in the rooms' order: Feather with the wind, Wisp against it, Feather both ways, Lumen's ladder, the carried Wisp, Feather twice. */
const KEYS = ['feather', 'wisp', 'feather', 'lumen', 'wisp', 'feather'];
/** The first spark lights the socket before the short hard room. The second, fetched off the Lumen ladder, lights the socket at its top. */
const CLEAR_KINDLED = ['2b-sea:2'];
const SECRETS_KINDLED = ['2b-sea:2', '2b-sea:3'];
/** The seam ledge, where 2c-vault's entry lantern is one hop up. */
const TOP_LEDGE = 339;

function play(name: string) {
  const { replay } = parseReplay(readFileSync(`scripts/replays/${name}.json`, 'utf8'), worldNamed);
  const trace = playReplay(replay, world);
  const runs = [startRun(world, replay.start), ...trace];
  const events = trace.flatMap((run, i) => runEvents(runs[i]!, run, world));
  return { replay, trace, events, end: trace.at(-1)! };
}

type Events = ReturnType<typeof play>['events'];
const potionsTaken = (events: Events) => events.flatMap((e) => (e.kind === 'potionTaken' ? [e.potion] : []));
const kindled = (events: Events) => events.flatMap((e) => (e.kind === 'lanternKindled' ? [world.entities.lanterns[e.lantern]!.id] : []));

describe('2b-sea, the Cap Sea', () => {
  it('has fixed lanterns at 152, 194 and 254, two sockets between the last two and one above, and none in a band handover', () => {
    const lanterns = ours(world.entities.lanterns).map((l) => [l.id, l.base.y, l.dormant]);
    expect(lanterns).toEqual([
      ['2b-sea:0', 152, false],
      ['2b-sea:1', 194, false],
      ['2b-sea:2', 205, true],
      ['2b-sea:3', 230, true],
      ['2b-sea:4', 254, false],
      ['2b-sea:5', 270, true],
    ]);
  });

  it('has two sparks for three sockets, each below a socket it can light', () => {
    const sparks = ours(world.entities.sparks).map((s) => s.pos.y);
    expect(sparks).toEqual([175.5, 227.5]);
  });

  it('holds six key pods and two decoys, at most one key per 30 tiles, and two seeds', () => {
    const pods = world.entities.potions.filter((p) => inSection(p.pos.y));
    expect(pods.map((p) => p.kind).sort()).toEqual([...KEYS, 'ember', 'lumen'].sort());
    expect(KEYS.length).toBeLessThanOrEqual(Math.ceil((section.top - section.bottom) / 30));
    expect(ours(world.entities.seeds)).toHaveLength(2);
  });

  for (const name of ['biome-2-b-sea-clear', 'biome-2-b-sea-secrets']) {
    it(`${name} starts at the entry lantern with the dash and ends on the seam ledge with no death`, () => {
      const { replay, trace, events, end } = play(name);
      expect(replay.start).toMatchObject({ mode: 'normal', checkpoint: lantern('2b-sea:0').index, powers: { dash: true, glide: false } });
      expect(events.filter((e) => e.kind === 'died')).toEqual([]);
      expect(trace.every((run) => run.player.pos.y >= section.bottom)).toBe(true);
      expect(end.player.mode.kind).toBe('grounded');
      expect(end.player.pos.y).toBe(TOP_LEDGE);
    });
  }

  it('drinks only the keys on the clear replay, in the rooms\' order, and lights the socket before the short hard room', () => {
    const { events } = play('biome-2-b-sea-clear');
    expect(potionsTaken(events)).toEqual(KEYS);
    expect(events.filter((e) => e.kind === 'sparkTaken')).toHaveLength(1);
    expect(kindled(events)).toEqual(CLEAR_KINDLED);
    expect(events.some((e) => e.kind === 'seedTaken')).toBe(false);
  });

  it('fetches the second spark off the Lumen ladder on the secrets replay, lights the socket at its top, and takes both seeds', () => {
    const { events } = play('biome-2-b-sea-secrets');
    expect(potionsTaken(events)).toEqual(KEYS);
    expect(events.filter((e) => e.kind === 'sparkTaken')).toHaveLength(2);
    expect(kindled(events)).toEqual(SECRETS_KINDLED);
    const seeds = events.flatMap((e) => (e.kind === 'seedTaken' ? [world.entities.seeds[e.seed]!.id] : []));
    expect(seeds.sort()).toEqual(ours(world.entities.seeds).map((s) => s.id).sort());
  });
});
