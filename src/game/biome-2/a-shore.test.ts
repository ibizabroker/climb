import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseReplay } from '../../debug/replay-json';
import { loadWorld } from '../../level/worlds';
import { runEvents } from '../../sim/events';
import { playReplay } from '../../sim/replay';
import { NEW_CLIMB, startRun } from '../../sim/run-types';
import { worldNamed } from '../worlds';

const world = loadWorld('biome-2');
const section = world.entities.sections.find((s) => s.id === '2a-shore')!;
const ours = <T extends { readonly id: string }>(list: readonly T[]) => list.filter((e) => e.id.startsWith('2a-shore:'));
const inSection = <T extends { readonly pos: { readonly y: number } }>(list: readonly T[]) => list.filter((e) => e.pos.y < section.top);
/** The pods the main route drinks, in order, one for each room: each is the only way on. */
const CLEAR_POTIONS = ['wisp', 'lumen', 'feather', 'wisp'];

function play(name: string) {
  const { replay } = parseReplay(readFileSync(`scripts/replays/${name}.json`, 'utf8'), worldNamed);
  const trace = playReplay(replay, world);
  const runs = [startRun(world, replay.start), ...trace];
  const events = trace.flatMap((run, i) => runEvents(runs[i]!, run, world));
  return { replay, trace, events, end: trace.at(-1)! };
}

const kinds = (events: ReturnType<typeof play>['events'], kind: string) => events.filter((e) => e.kind === kind);

describe('2a-shore, the shore at dusk', () => {
  it('has the entry lantern and one at 68, each with a socket above it at 33 and 86', () => {
    const lanterns = ours(world.entities.lanterns).map((l) => [l.base.y, l.dormant]);
    expect(lanterns).toEqual([[2, false], [33, true], [68, false], [86, true]]);
  });

  it('puts two sparks on the main line, each below its socket, two seeds, and four pods', () => {
    expect(ours(world.entities.sparks).map((s) => s.pos.y)).toEqual([26.5, 82.5]);
    expect(ours(world.entities.seeds)).toHaveLength(2);
    expect(inSection(world.entities.potions).map((p) => p.kind)).toEqual(CLEAR_POTIONS);
  });

  for (const name of ['biome-2-a-shore-clear', 'biome-2-a-shore-secrets']) {
    it(`${name} starts at the spawn with the dash and ends on the top ledge with no death`, () => {
      const { replay, trace, events, end } = play(name);
      expect(replay.start).toMatchObject(NEW_CLIMB);
      expect(startRun(world, replay.start).powers).toEqual({ dash: true, glide: false });
      expect(kinds(events, 'died')).toEqual([]);
      expect(trace.every((run) => run.player.pos.y < section.top)).toBe(true);
      expect(end.player.mode.kind).toBe('grounded');
      expect(end.player.pos.y).toBe(section.top - 1);
    });
  }

  it('drinks one pod per room on the main route, takes both sparks and lights both sockets with them', () => {
    const { events } = play('biome-2-a-shore-clear');
    expect(kinds(events, 'potionTaken').map((e) => (e.kind === 'potionTaken' ? e.potion : null))).toEqual(CLEAR_POTIONS);
    expect(kinds(events, 'sparkTaken')).toHaveLength(2);
    expect(kinds(events, 'lanternKindled')).toHaveLength(2);
    expect(kinds(events, 'seedTaken')).toEqual([]);
    expect(kinds(events, 'dashed').length).toBeGreaterThan(0);
  });

  it('takes both seeds on the secrets replay with the one Lumen drink', () => {
    const { events } = play('biome-2-a-shore-secrets');
    expect(kinds(events, 'seedTaken')).toHaveLength(2);
    expect(kinds(events, 'potionTaken').map((e) => (e.kind === 'potionTaken' ? e.potion : null))).toEqual(CLEAR_POTIONS);
  });
});
