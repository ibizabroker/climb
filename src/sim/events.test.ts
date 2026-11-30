import { describe, expect, it } from 'vitest';
import { runEvents, type RunEvent } from './events';
import { stepPlayer } from './player';
import { NEW_CLIMB, startRun, type RunState } from './run-types';
import { script } from './testkit';
import { DEFAULT_TUNING } from './tuning';
import { IDLE_FRAME, type InputFrame, type Player } from './types';
import { TEST_ROOM, type World } from './world';

interface Step {
  readonly player: Player;
  readonly events: readonly RunEvent[];
}

/** Steps the player and reads each step's events. `input` sees the player before the step. */
function play(world: World, steps: number, input: (player: Player, step: number) => InputFrame): Step[] {
  const trace: Step[] = [];
  let run: RunState = startRun(world, NEW_CLIMB);
  for (let step = 0; step < steps; step++) {
    const player = stepPlayer(run.player, input(run.player, step), world, DEFAULT_TUNING);
    const next: RunState = { ...run, step: run.step + 1, player };
    trace.push({ player, events: runEvents(run, next, world) });
    run = next;
  }
  return trace;
}

const kinds = (trace: readonly Step[]) => trace.flatMap((s) => s.events.map((e) => e.kind));
const falling = (player: Player) => player.mode.kind === 'airborne' && player.vel.y < 0;

describe('runEvents, from the player', () => {
  it('reports a jump on the step that launches and a landing with the speed of the fall', () => {
    const frames = script({ steps: 10, jump: true }, { steps: 200 });
    const trace = play(TEST_ROOM, frames.length, (_, step) => frames[step]!);
    expect(trace[0]?.events).toEqual([{ kind: 'jumped' }]);
    expect(kinds(trace)).toEqual(['jumped', 'landed']);
    const landing = trace.findIndex((s) => s.events.some((e) => e.kind === 'landed'));
    expect(trace[landing]?.events).toEqual([{ kind: 'landed', speed: -trace[landing - 1]!.player.vel.y }]);
    expect(trace[landing - 1]!.player.vel.y).toBeLessThan(-5);
  });

  it('reports a landing and then a jump when a buffered jump fires on the landing step', () => {
    const nearFloor = (player: Player) => falling(player) && player.pos.y - TEST_ROOM.spawn.y < 0.3;
    let rePressed = false;
    const trace = play(TEST_ROOM, 200, (player, step) => {
      const press = step === 0 || (!rePressed && nearFloor(player));
      if (step > 0 && press) rePressed = true;
      return { ...IDLE_FRAME, jumpHeld: press, jumpPressed: press };
    });
    expect(trace.map((s) => s.events.map((e) => e.kind)).filter((e) => e.length > 0)).toEqual([
      ['jumped'],
      ['landed', 'jumped'],
      ['landed'],
    ]);
  });

  it('reports no landing for a coyote jump off a ledge', () => {
    let pressed = false;
    const trace = play(TEST_ROOM, 120, (player) => {
      const press = !pressed && player.mode.kind === 'airborne';
      if (press) pressed = true;
      return { ...IDLE_FRAME, move: 1, jumpHeld: press, jumpPressed: press };
    });
    expect(pressed).toBe(true);
    expect(kinds(trace).slice(0, 2)).toEqual(['jumped', 'landed']);
  });
});
