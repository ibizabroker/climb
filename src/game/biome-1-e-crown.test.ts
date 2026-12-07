import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseReplay } from '../debug/replay-json';
import { worldNamed } from './worlds';
import { runEvents } from '../sim/events';
import { playReplay } from '../sim/replay';
import { DYING_STEPS, stepRun } from '../sim/run';
import { startRun, type RunState } from '../sim/run-types';
import type { InputFrame } from '../sim/types';
import { loadWorld } from '../level/worlds';

const world = loadWorld('biome-1');
/** The last lantern's floor, where the potion rooms above the lantern at 618 end and the finale begins. */
const CROWN_FLOOR = 809;
function play(name: string) {
  const { replay } = parseReplay(readFileSync(`scripts/replays/${name}.json`, 'utf8'), worldNamed);
  const trace = playReplay(replay, world);
  const runs = [startRun(world, replay.start), ...trace];
  const events = trace.flatMap((run, i) => runEvents(runs[i]!, run, world));
  return { replay, trace, events, end: trace.at(-1)! };
}

const standsAt = (run: RunState, y: number) => run.player.mode.kind === 'grounded' && run.player.pos.y === y;

describe('e-crown, the gauntlet and the crown', () => {
  it('retries the potion rooms after a death on the second Lumen run: every pod is back and the same inputs climb again', () => {
    const { replay, trace } = play('biome-1-e-crown-upper');
    const onLadder = trace.findIndex((run) => run.potion?.kind === 'lumen' && run.player.pos.y > 646 && standsAt(run, run.player.pos.y));
    expect(onLadder).toBeGreaterThan(0);
    const idle: InputFrame = { move: 0, jumpHeld: false, jumpPressed: false, dashHeld: false, dashPressed: false };
    const there = trace[onLadder]!;
    let run: RunState = { ...there, player: { ...there.player, mode: { kind: 'dead', cause: 'thorns' } }, phase: { kind: 'dying', steps: 0 } };
    for (let i = 0; i < DYING_STEPS; i++) run = stepRun(run, idle, world, replay.tuning);
    const fresh = startRun(world, replay.start);
    expect(run.potion).toBeNull();
    expect(run.potionSpots).toEqual(fresh.potionSpots);
    expect(run.crumblers).toEqual(fresh.crumblers);
    expect(run.player).toEqual(fresh.player);
    let climbed = false;
    for (const frame of replay.frames) {
      run = stepRun(run, frame, world, replay.tuning);
      expect(run.player.mode.kind).not.toBe('dead');
      climbed ||= standsAt(run, CROWN_FLOOR);
    }
    expect(climbed).toBe(true);
  });
});
