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

/** Plays the replay `name`, carrying `sparks` from its start when given. */
function play(name: string, sparks = 0) {
  const parsed = parseReplay(readFileSync(`scripts/replays/${name}.json`, 'utf8'), worldNamed).replay;
  const replay = parsed.start.mode === 'normal' ? { ...parsed, start: { ...parsed.start, sparks: sparkCount(sparks) } } : parsed;
  const trace = playReplay(replay, world);
  const runs = [startRun(world, replay.start), ...trace];
  const events = trace.flatMap((run, i) => runEvents(runs[i]!, run, world));
  return { events };
}

const kindled = (events: ReturnType<typeof play>['events']) =>
  events.flatMap((e) => (e.kind === 'lanternKindled' ? [world.entities.lanterns[e.lantern]!.base.y] : []));

describe('2c-vault, the Gill Vault', () => {
  it('lets a spark carried along the main route pass the socket at 397 and light the one at 449', () => {
    expect(kindled(play('biome-2-c-vault-clear', 1).events)).toEqual([449]);
  });

  it('lights the socket at 397 with the first spark and the one at 495 with the spark beside the curtain', () => {
    expect(kindled(play('biome-2-c-vault-secrets').events)).toEqual([397, 495]);
  });

  it('has no pod above the dark vault, so the dash and the glide do the climbing', () => {
    const { bottom, top } = world.entities.sections.find((section) => section.id === '2c-vault')!;
    const inside = world.entities.potions.filter(({ pos }) => pos.y >= bottom && pos.y < top);
    expect(inside.map(({ kind }) => kind)).toEqual(['lumen']);
  });
});
