import type { Crumbler } from '../level/entities';
import { SHAKE_STEPS } from '../sim/crumble';
import type { CrumblerState, RunState } from '../sim/run-types';
import { STEP_HZ } from '../sim/types';
import type { TerrainPiece } from './terrain';

/** Seconds a fallen crumbler takes to drop out of sight. */
export const FALL_SECONDS = 0.9;
/** Seconds a returned crumbler takes to fade back in before it is part of the rock again. */
export const RETURN_SECONDS = 0.35;

const GRAVITY = 4.4;
const TUMBLE = 0.7;

/** Where one crumbler draws. `seated` is part of the terrain's own field, and the rest place the loose piece. */
export interface CrumblerLook {
  readonly seated: boolean;
  /** Tiles the piece is moved from where it was built. */
  readonly x: number;
  readonly y: number;
  /** Radians about the piece's centre. */
  readonly angle: number;
  readonly opacity: number;
}

const SEATED: CrumblerLook = { seated: true, x: 0, y: 0, angle: 0, opacity: 1 };

/**
 * What a crumbler looks like in `state`. `returnAge` is the seconds since it came back, or null when it did not
 * just come back. A shaking one trembles harder the closer it is to falling. A fallen one drops, tumbles toward
 * `side`, and fades, then draws nothing until it returns.
 */
export function crumblerLook(state: CrumblerState, returnAge: number | null, side: 1 | -1): CrumblerLook {
  switch (state.kind) {
    case 'standing':
      if (returnAge === null || returnAge >= RETURN_SECONDS) return SEATED;
      return { ...SEATED, seated: false, opacity: returnAge / RETURN_SECONDS };
    case 'shaking': {
      const strength = 0.35 + (0.65 * state.steps) / SHAKE_STEPS;
      return {
        seated: false,
        x: 0.06 * strength * Math.sin(state.steps * 1.7),
        y: 0.03 * strength * Math.sin(state.steps * 2.3 + 1),
        angle: 0,
        opacity: 1,
      };
    }
    case 'gone': {
      const seconds = state.steps / STEP_HZ;
      return {
        seated: false,
        x: 0,
        y: -GRAVITY * seconds * seconds,
        angle: side * TUMBLE * seconds,
        opacity: Math.max(0, 1 - seconds / FALL_SECONDS),
      };
    }
  }
}

export interface Crumblers {
  /** Draws every crumbler as `run` has it. `now` is seconds, and times the fade back in. */
  frame(run: RunState, now: number): void;
}

/** Draws each crumbler as its own terrain piece, so the static field never rebakes while the player climbs past. */
export function createCrumblers(crumblers: readonly Crumbler[], pieces: readonly TerrainPiece[]): Crumblers {
  const wasGone = crumblers.map(() => false);
  const returnedAt: (number | null)[] = crumblers.map(() => null);
  return {
    frame(run, now) {
      crumblers.forEach(({ index, rect }, i) => {
        const piece = pieces[i]!;
        const state = run.crumblers[index]!;
        if (state.kind === 'gone') wasGone[i] = true;
        else if (wasGone[i]) {
          wasGone[i] = false;
          if (state.kind === 'standing') returnedAt[i] = now;
        }
        const since = returnedAt[i] ?? null;
        const look = crumblerLook(state, since === null ? null : now - since, index % 2 === 0 ? 1 : -1);
        piece.seat(look.seated);
        if (look.seated) return;
        const cx = (rect.left + rect.right) / 2;
        const cy = (rect.bottom + rect.top) / 2;
        const sin = Math.sin(look.angle);
        const cos = Math.cos(look.angle);
        piece.mesh.position.set(cx - (cos * cx - sin * cy) + look.x, cy - (sin * cx + cos * cy) + look.y, 0);
        piece.mesh.rotation.z = look.angle;
        piece.mesh.visible = look.opacity > 0;
        piece.setOpacity(look.opacity);
      });
    },
  };
}
