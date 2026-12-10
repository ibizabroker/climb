import { POWERS } from '../level/entities';
import { stepRun } from '../sim/run';
import type { Powers, RunState } from '../sim/run-types';
import { stepShadow } from '../sim/shadow';
import type { Tuning } from '../sim/tuning';
import type { InputFrame, Player } from '../sim/types';
import type { World } from '../sim/world';

/**
 * God mode for playtesting levels, turned on with `?god` on the dev server. A build that included it would fail. It works on the run after each step, so the
 * sim itself never changes and replays stay bit-exact.
 *
 * - Umbo cannot die: a step that kills him is undone, and he stops where he stood.
 *   The shadow's touch does nothing at all: he moves on, and it keeps following.
 * - Every power is on.
 * - `F` toggles flight. While flying, the arrow keys or WASD move Umbo through rock in any direction; hold Shift to go
 *   faster. The shadow follows him there too.
 */
export interface God {
  /** The run after the step, with death undone, powers on and flight applied. */
  readonly after: (previous: RunState, current: RunState, input: InputFrame, tuning: Tuning) => RunState;
}

const FLY_TILES_PER_STEP = 0.1;
const FAST = 4;

export function createGod(target: Window, world: World): God {
  const held = new Set<string>();
  const everyPower = Object.fromEntries(POWERS.map((power) => [power, true])) as Powers;
  let flying = false;
  target.addEventListener('keydown', (event) => {
    if (event.code === 'KeyF' && !event.repeat) {
      flying = !flying;
      console.info(`[god] flight ${flying ? 'on' : 'off'}`);
    }
    held.add(event.code);
  });
  target.addEventListener('keyup', (event) => held.delete(event.code));
  target.addEventListener('blur', () => held.clear());
  console.info('[god] on: no deaths, every power; F toggles flight (arrows/WASD, Shift for speed)');

  const axis = (minus: readonly string[], plus: readonly string[]) =>
    (plus.some((code) => held.has(code)) ? 1 : 0) - (minus.some((code) => held.has(code)) ? 1 : 0);

  return {
    after(previous, current, input, tuning) {
      let run: RunState = { ...current, powers: everyPower };
      if (run.player.mode.kind === 'dead' && run.player.mode.cause === 'shadow' && run.sick && previous.sick) {
        // A shadow one step short of walking cannot kill, so the step is taken again with one.
        const harmless = { ...previous, sick: { ...previous.sick, path: previous.sick.path.slice(1) } };
        run = { ...stepRun(harmless, input, world, tuning), powers: everyPower, sick: run.sick };
      }
      if (run.player.mode.kind === 'dead') {
        // Undo the whole step, respawn timer included. Thorns hold Umbo up like a floor, so a jump leaves them, and a long
        // fall starts over from here.
        const { pos } = previous.player;
        const thorns = run.player.mode.cause === 'thorns';
        const player: Player = {
          pos,
          vel: { x: 0, y: 0 },
          mode: thorns
            ? { kind: 'grounded' }
            : { kind: 'airborne', origin: { via: 'drop' }, steps: 0, bufferedJump: null, fallFrom: pos.y },
        };
        run = { ...previous, powers: everyPower, player };
      }
      if (!flying) return run;
      const speed = FLY_TILES_PER_STEP * (held.has('ShiftLeft') || held.has('ShiftRight') ? FAST : 1);
      const x = previous.player.pos.x + axis(['ArrowLeft', 'KeyA'], ['ArrowRight', 'KeyD']) * speed;
      const y = previous.player.pos.y + axis(['ArrowDown', 'KeyS'], ['ArrowUp', 'KeyW']) * speed;
      const player: Player = {
        pos: { x, y },
        vel: { x: 0, y: 0 },
        mode: { kind: 'airborne', origin: { via: 'drop' }, steps: 0, bufferedJump: null, fallFrom: y },
      };
      const { sick } = stepShadow({ ...previous, player }, { before: previous, input, world, tuning });
      return { ...run, player, ...(sick && { sick }) };
    },
  };
}
