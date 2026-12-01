import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseReplay } from '../debug/replay-json';
import { loadWorld } from '../level/worlds';
import { runEvents } from '../sim/events';
import { playReplay } from '../sim/replay';
import { NEW_CLIMB, startRun } from '../sim/run-types';
import { STEP_HZ } from '../sim/types';
import { worldNamed } from './worlds';

/**
 * The expert clear is the five section clears joined at their seams, about 2 minutes 15 seconds. The plan's 180 to
 * 360 seconds was a guess before the sections existed; the floor here keeps a shortcut past a section from passing.
 */
const EXPERT_SECONDS = { min: 120, max: 360 };

describe('biome-1-clear, the whole biome from a new climb', () => {
  const world = loadWorld('biome-1');
  const { replay } = parseReplay(readFileSync('scripts/replays/biome-1-clear.json', 'utf8'), worldNamed);
  const trace = playReplay(replay, world);
  const runs = [startRun(world, replay.start), ...trace];
  const events = trace.flatMap((run, i) => runEvents(runs[i]!, run, world));
  const finished = trace.find((run) => run.finishedAt !== null)!;

  it('starts where New Climb does and finishes once, at the crown, with no death', () => {
    expect(replay.start).toEqual(NEW_CLIMB);
    expect(events.filter((e) => e.kind === 'died')).toEqual([]);
    expect(events.filter((e) => e.kind === 'biomeFinished')).toHaveLength(1);
    expect(finished.player.pos.y).toBe(world.entities.shrines.find((s) => s.kind === 'crown')!.base.y);
  });

  it('earns the dash at the shrine and enters every section in order', () => {
    expect(finished.powers.dash).toBe(true);
    expect(events.filter((e) => e.kind === 'powerUnlocked')).toEqual([{ kind: 'powerUnlocked', power: 'dash' }]);
    const entered = events.flatMap((e) => (e.kind === 'sectionEntered' ? [e.section] : []));
    expect(entered).toEqual(world.entities.sections.slice(1).map((s) => s.id));
  });

  it(`takes an expert ${EXPERT_SECONDS.min} to ${EXPERT_SECONDS.max} seconds`, () => {
    const seconds = finished.finishedAt! / STEP_HZ;
    expect(seconds).toBeGreaterThanOrEqual(EXPERT_SECONDS.min);
    expect(seconds).toBeLessThanOrEqual(EXPERT_SECONDS.max);
  });
});
