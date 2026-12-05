import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseReplay } from '../../debug/replay-json';
import { loadWorld } from '../../level/worlds';
import { runEvents } from '../../sim/events';
import { playReplay } from '../../sim/replay';
import { GAMER_START, NEW_CLIMB, startRun } from '../../sim/run-types';
import { STEP_HZ } from '../../sim/types';
import { worldNamed } from '../worlds';

/** The floor keeps a route that skips a section from passing. */
const EXPERT_SECONDS = { min: 180, max: 300 };

const world = loadWorld('biome-2');
const gate = world.entities.shrines.find((s) => s.kind === 'crown')!;

function play(name: string) {
  const { replay } = parseReplay(readFileSync(`scripts/replays/${name}.json`, 'utf8'), worldNamed);
  const trace = playReplay(replay, world);
  const runs = [startRun(world, replay.start), ...trace];
  const events = trace.flatMap((run, i) => runEvents(runs[i]!, run, world));
  return { replay, events, finished: trace.find((run) => run.finishedAt !== null)! };
}

describe('biome-2-clear, the whole biome from its spawn', () => {
  const { replay, events, finished } = play('biome-2-clear');

  it('starts where Biome 1 hands over, with the dash, and finishes once, at the gate, with no death', () => {
    expect(replay.start).toEqual(NEW_CLIMB);
    expect(startRun(world, replay.start).powers).toEqual({ dash: true, glide: false });
    expect(events.filter((e) => e.kind === 'died')).toEqual([]);
    expect(events.filter((e) => e.kind === 'biomeFinished')).toHaveLength(1);
    expect(finished.player.pos.y).toBe(gate.base.y);
  });

  it('earns the glide at its shrine and first enters every section in order', () => {
    expect(events.filter((e) => e.kind === 'powerUnlocked')).toEqual([{ kind: 'powerUnlocked', power: 'glide' }]);
    const entered = events.flatMap((e) => (e.kind === 'sectionEntered' ? [e.section] : []));
    expect([...new Set(entered)]).toEqual(world.entities.sections.slice(1).map((s) => s.id));
  });

  it(`takes an expert ${EXPERT_SECONDS.min} to ${EXPERT_SECONDS.max} seconds`, () => {
    const seconds = finished.finishedAt! / STEP_HZ;
    expect(seconds).toBeGreaterThanOrEqual(EXPERT_SECONDS.min);
    expect(seconds).toBeLessThanOrEqual(EXPERT_SECONDS.max);
  });
});

describe('biome-2-gamer, the same inputs as a gamer run, with no lantern to light', () => {
  const { replay, events, finished } = play('biome-2-gamer');

  it('clears the biome at the gate with no death', () => {
    expect(replay.start).toEqual(GAMER_START);
    expect(events.filter((e) => e.kind === 'died')).toEqual([]);
    expect(finished.player.pos.y).toBe(gate.base.y);
  });
});
