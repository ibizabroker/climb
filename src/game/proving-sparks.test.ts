import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseReplay } from '../debug/replay-json';
import { runEvents } from '../sim/events';
import { LANTERN_REACH } from '../sim/lanterns';
import { playReplay } from '../sim/replay';
import { startRun, type NormalRun, type RunState } from '../sim/run-types';
import { touchesReach } from '../sim/triggers';
import { worldNamed } from './worlds';

const normal = (run: RunState): NormalRun => {
  if (run.mode !== 'normal') throw new Error('expected a normal run');
  return run;
};

describe('the proving-sparks replay', () => {
  const { replay } = parseReplay(readFileSync('scripts/replays/proving-sparks.json', 'utf8'), worldNamed);
  const world = worldNamed(replay.world)!;
  const start = startRun(world, replay.start);
  const trace = playReplay(replay, world).map(normal);
  const [left, right] = world.entities.lanterns;
  const events = trace.flatMap((run, i) => runEvents(trace[i - 1] ?? start, run, world));
  const kindled = trace.findIndex((run) => run.lit[left!.index]);

  it('lands on both sockets in one step with one spark and lights only the first', () => {
    for (const lantern of [left!, right!]) expect(touchesReach(trace[kindled]!.player, lantern.base, LANTERN_REACH)).toBe(true);
    expect(trace[kindled - 1]!.sparks).toBe(1);
    expect(trace[kindled]).toMatchObject({ sparks: 0, lit: [true, false], checkpoint: left!.index });
  });

  it('takes the second spark, dies on thorns, and comes back at the lit socket still carrying it', () => {
    expect(events.map((event) => event.kind).filter((kind) => ['sparkTaken', 'lanternKindled', 'died', 'respawned'].includes(kind))).toEqual([
      'sparkTaken',
      'lanternKindled',
      'sparkTaken',
      'died',
      'respawned',
      'lanternKindled',
    ]);
    const back = trace.findIndex((run) => run.phase.kind === 'arriving');
    expect(trace[back]).toMatchObject({ sparks: 1, sparkTaken: [true, true, false], lit: [true, false], player: { pos: left!.base } });
    expect(touchesReach(trace[back]!.player, right!.base, LANTERN_REACH)).toBe(false);
  });

  it('spends the carried spark on the other socket, at the same height, and the checkpoint stays on the first', () => {
    expect(trace.at(-1)).toMatchObject({ sparks: 0, lit: [true, true], checkpoint: left!.index });
  });
});
