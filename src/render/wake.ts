import { Vector4 } from 'three';
import type { Body, Player } from '../sim/types';

/** Marks the world remembers at once. Older marks are overwritten first. */
export const MARKS = 64;
/** Tiles Umbo travels between trail marks. */
const TRAIL_SPACING = 0.6;

/** How strongly each kind of mark wakes the world. Above 1.5, a mark also makes nearby fungi flare. */
const STRENGTH = { trail: 1, takeoff: 1.3, land: 2.4, grab: 2.2 } as const;

export interface Wake {
  /** The marks as x, y in tiles, the time made in seconds, and strength. Unused marks have strength 0. */
  readonly marks: { value: Vector4[] };
  /** Reads one simulation step for the marks it leaves. Render-only: the world remembers where Umbo has been. */
  readonly step: (previous: Player, current: Player, now: number) => void;
  /** Leaves one mark, for things other than Umbo's own steps that wake the world. */
  readonly mark: (x: number, y: number, now: number, strength: number) => void;
}

export function createWake(body: Body): Wake {
  const marks = { value: Array.from({ length: MARKS }, () => new Vector4(0, -100, -100, 0)) };
  let next = 0;
  let lastTrail: { x: number; y: number } | null = null;
  const mark = (x: number, y: number, now: number, strength: number) => {
    marks.value[next]?.set(x, y, now, strength);
    next = (next + 1) % MARKS;
  };

  return {
    marks,
    mark,
    step(previous, current, now) {
      const was = previous.mode.kind;
      const { mode, pos } = current;
      if (mode.kind === 'dead') {
        lastTrail = null;
        return;
      }
      // A dash keeps its height, so its end is no landing, and only a jump out of it takes off.
      const fromDash = was === 'dash';
      const launched = mode.kind === 'airborne' && mode.steps === 0 && (mode.origin.via === 'jump' || mode.origin.via === 'wallJump');
      if (was !== 'grounded' && mode.kind === 'grounded' && !fromDash) mark(pos.x, pos.y, now, STRENGTH.land);
      else if (was !== 'wallSlide' && mode.kind === 'wallSlide') {
        mark(pos.x + mode.side * body.halfWidth, pos.y + body.height * 0.5, now, STRENGTH.grab);
      } else if (was !== 'airborne' && mode.kind === 'airborne' && (!fromDash || launched)) mark(pos.x, pos.y, now, STRENGTH.takeoff);
      const centre = { x: pos.x, y: pos.y + body.height * 0.4 };
      if (!lastTrail || Math.hypot(centre.x - lastTrail.x, centre.y - lastTrail.y) > TRAIL_SPACING) {
        mark(centre.x, centre.y, now, STRENGTH.trail);
        lastTrail = centre;
      }
    },
  };
}
