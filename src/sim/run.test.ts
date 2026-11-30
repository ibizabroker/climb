import { describe, expect, it } from 'vitest';
import { runEvents } from './events';
import { spawnPlayer, stepPlayer } from './player';
import { ARRIVING_STEPS, DYING_STEPS, stepRun } from './run';
import { NEW_CLIMB, startRun, type RunState } from './run-types';
import { PIT, script, simulateRun, TOWER } from './testkit';
import { DEFAULT_TUNING } from './tuning';
import { IDLE_FRAME } from './types';

const WALK_OFF = script({ steps: 60, move: 1 }, { steps: 600 });

function deathStep(trace: readonly RunState[]): number {
  const at = trace.findIndex((run) => run.player.mode.kind === 'dead');
  expect(at).toBeGreaterThan(0);
  return at;
}

describe('stepRun, a fatal fall', () => {
  const trace = simulateRun(startRun(PIT, NEW_CLIMB), WALK_OFF, PIT);
  const died = deathStep(trace);

  it('fades out for 400 ms, respawns at the spawn, and fades in for 200 ms', () => {
    expect([DYING_STEPS, ARRIVING_STEPS]).toEqual([48, 24]);
    expect(trace[died - 1]!.phase).toEqual({ kind: 'playing' });
    expect(trace[died]!.phase).toEqual({ kind: 'dying', steps: 0 });
    expect(trace[died + 47]!.phase).toEqual({ kind: 'dying', steps: 47 });
    expect(trace[died + 48]!.phase).toEqual({ kind: 'arriving', steps: 0 });
    expect(trace[died + 48]!.player).toEqual(spawnPlayer(PIT));
    expect(trace[died + 71]!.phase).toEqual({ kind: 'arriving', steps: 23 });
    expect(trace[died + 72]!.phase).toEqual({ kind: 'playing' });
  });

  it('holds the dead player still under the fade and keeps counting steps', () => {
    expect(trace[died + 47]!.player).toBe(trace[died]!.player);
    expect(trace.map((run) => run.step)).toEqual(trace.map((_, i) => i + 1));
  });

  it('lets the player move while the screen fades in', () => {
    const moving = simulateRun(trace[died + 48]!, script({ steps: 10, move: 1 }), PIT);
    expect(moving.at(-1)!.phase.kind).toBe('arriving');
    expect(moving.at(-1)!.player.pos.x).toBeGreaterThan(PIT.spawn.x);
  });

  it('reports one death and one respawn', () => {
    const events = trace.flatMap((run, i) => runEvents(trace[i - 1] ?? startRun(PIT, NEW_CLIMB), run, PIT));
    expect(events.filter((event) => event.kind === 'died')).toEqual([{ kind: 'died', cause: 'fall' }]);
    expect(events.filter((event) => event.kind === 'respawned')).toHaveLength(1);
  });
});

describe('stepRun in a world without entities', () => {
  it('moves the player exactly as stepPlayer does', () => {
    const frames = script({ steps: 40, move: 1 }, { steps: 30, move: 1, jump: true }, { steps: 200, move: -1 }, { steps: 20, jump: true });
    let player = spawnPlayer(TOWER);
    let run: RunState = startRun(TOWER, NEW_CLIMB);
    for (const frame of [...frames, IDLE_FRAME]) {
      player = stepPlayer(player, frame, TOWER, DEFAULT_TUNING);
      run = stepRun(run, frame, TOWER, DEFAULT_TUNING);
      expect(run.player).toEqual(player);
    }
    expect(player.pos).not.toEqual(TOWER.spawn);
  });
});
