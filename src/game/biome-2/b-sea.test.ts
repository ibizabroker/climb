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
/** Each room's key, bottom first, as [pod, height]: Feather with the wind, Wisp under the roof, Feather both ways, Lumen's ladder, the carried Wisp, Feather in two winds. */
const KEYS = [['feather', 178], ['wisp', 194], ['feather', 205], ['lumen', 215], ['wisp', 254], ['feather', 293]] as const;
/** The Ember beside the first Feather replaces it. The Feather beside the first Wisp floats into the thorn roof over the lantern. */
const DECOYS = [['ember', 178], ['feather', 194]] as const;
/** The seam ledge, where 2c-vault's entry lantern is one hop up. */
const TOP_LEDGE = 339;
/** Where the clear replay stands beside a socket with the first spark still carried: the floor under the step at 206, and M beside the ledge at 230. */
const PASSED = [205, 230];

function play(name: string) {
  const { replay } = parseReplay(readFileSync(`scripts/replays/${name}.json`, 'utf8'), worldNamed);
  const trace = playReplay(replay, world);
  const runs = [startRun(world, replay.start), ...trace];
  const events = trace.flatMap((run, i) => runEvents(runs[i]!, run, world).map((event) => ({ ...event, at: run })));
  return { replay, trace, events, end: trace.at(-1)! };
}

type Events = ReturnType<typeof play>['events'];
const potionsTaken = (events: Events) => events.flatMap((e) => (e.kind === 'potionTaken' ? [e.potion] : []));
const kindled = (events: Events) => events.flatMap((e) => (e.kind === 'lanternKindled' ? [world.entities.lanterns[e.lantern]!.id] : []));
const pods = () => world.entities.potions.filter((p) => inSection(p.pos.y)).map((p) => [p.kind, Math.floor(p.pos.y)]);

describe('2b-sea, the Cap Sea', () => {
  it('has fixed lanterns at 152, 194 and 254, sockets at 206 and 230 between the first two, and one at 269 above', () => {
    const lanterns = ours(world.entities.lanterns).map((l) => [l.id, l.base.y, l.dormant]);
    expect(lanterns).toEqual([
      ['2b-sea:0', 152, false],
      ['2b-sea:1', 194, false],
      ['2b-sea:2', 206, true],
      ['2b-sea:3', 230, true],
      ['2b-sea:4', 254, false],
      ['2b-sea:5', 269, true],
    ]);
  });

  it('has two sparks for three sockets, the first on the main line and the second on a hidden ledge', () => {
    expect(ours(world.entities.sparks).map((s) => s.pos.y)).toEqual([175.5, 227.5]);
  });

  // The plan asks for at most one main-route pod per 30 tiles. The section breaks that on purpose at the bottom: Feather,
  // Wisp, Feather and Lumen are taught and tested in four short rooms from 178 to 215, and the upper half spaces its
  // two keys 39 tiles apart.
  it('holds six keys and two decoys where the rooms put them, with four keys in the 37 tiles from 178 to 215', () => {
    expect(pods().sort()).toEqual([...KEYS, ...DECOYS].map(([kind, y]) => [kind, y]).sort());
    const keyHeights = KEYS.map(([, y]) => y);
    expect(keyHeights.slice(1).map((y, i) => y - keyHeights[i]!)).toEqual([16, 11, 10, 39, 39]);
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

  it('drinks only the keys on the clear replay, in the rooms\' order, and takes no seed', () => {
    const { events } = play('biome-2-b-sea-clear');
    expect(potionsTaken(events)).toEqual(KEYS.map(([kind]) => kind));
    expect(events.some((e) => e.kind === 'seedTaken')).toBe(false);
  });

  it('carries the first spark past both lower sockets on the clear replay and lights the socket at 269 with it', () => {
    const { trace, events } = play('biome-2-b-sea-clear');
    expect(events.filter((e) => e.kind === 'sparkTaken')).toHaveLength(1);
    expect(kindled(events)).toEqual(['2b-sea:5']);
    for (const y of PASSED) {
      const standing = trace.filter((run) => run.player.mode.kind === 'grounded' && run.player.pos.y === y);
      expect(standing.length).toBeGreaterThan(0);
      expect(standing.every((run) => run.mode === 'normal' && run.sparks === 1)).toBe(true);
    }
    const lit = events.find((e) => e.kind === 'lanternKindled')!;
    expect(lit.at.player.pos.y).toBe(269);
  });

  it('spends the first spark on the step at 206 on the secrets replay, fetches the second off Lumen\'s ladder for the ledge above it, and takes both seeds', () => {
    const { events } = play('biome-2-b-sea-secrets');
    expect(potionsTaken(events)).toEqual(KEYS.map(([kind]) => kind));
    expect(events.filter((e) => e.kind === 'sparkTaken')).toHaveLength(2);
    expect(kindled(events)).toEqual(['2b-sea:2', '2b-sea:3']);
    const seeds = events.flatMap((e) => (e.kind === 'seedTaken' ? [world.entities.seeds[e.seed]!.id] : []));
    expect(seeds.sort()).toEqual(ours(world.entities.seeds).map((s) => s.id).sort());
  });
});
