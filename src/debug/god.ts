import { POWERS, type Power } from '../level/entities';
import type { RunState } from '../sim/run-types';
import type { Player } from '../sim/types';

/**
 * God mode for playtesting levels, turned on with `?god` on the dev server. A build that included it would fail. It works on the run after each step, so the
 * sim itself never changes and replays stay bit-exact.
 *
 * - Umbo cannot die: a step that kills him is undone, and he stops where he stood.
 * - Every power is on.
 * - `F` toggles flight. While flying, the arrow keys or WASD move Umbo through rock in any direction; hold Shift to go
 *   faster.
 */
export interface God {
  /** The run after the step, with death undone, powers on and flight applied. */
  readonly after: (previous: RunState, current: RunState) => RunState;
}

const FLY_TILES_PER_STEP = 0.1;
const FAST = 4;

export function createGod(target: Window): God {
  const held = new Set<string>();
  const everyPower = Object.fromEntries(POWERS.map((power) => [power, true])) as Record<Power, boolean>;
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
    after(previous, current) {
      let run: RunState = { ...current, powers: everyPower };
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
        run = { ...previous, powers: run.powers, player };
      }
      if (!flying) return run;
      const speed = FLY_TILES_PER_STEP * (held.has('ShiftLeft') || held.has('ShiftRight') ? FAST : 1);
      const x = previous.player.pos.x + axis(['ArrowLeft', 'KeyA'], ['ArrowRight', 'KeyD']) * speed;
      const y = previous.player.pos.y + axis(['ArrowDown', 'KeyS'], ['ArrowUp', 'KeyW']) * speed;
      return {
        ...run,
        player: {
          pos: { x, y },
          vel: { x: 0, y: 0 },
          mode: { kind: 'airborne', origin: { via: 'drop' }, steps: 0, bufferedJump: null, fallFrom: y },
        },
      };
    },
  };
}
