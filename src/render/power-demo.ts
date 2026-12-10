import type { Power } from '../level/entities';
import { GLIDE_FALL } from '../sim/glide';
import { dashSteps } from '../sim/player';
import { DEFAULT_TUNING } from '../sim/tuning';
import { IDLE_FRAME, STEP_HZ, type InputFrame, type Player, type Rect, type Side } from '../sim/types';

/** Both demos loop every three seconds and end where they begin, so the loop shows no cut. */
export const DEMO_STEPS = 3 * STEP_HZ;

const DASH_STEPS = dashSteps(DEFAULT_TUNING);
const DASH_TILES_PER_STEP = DEFAULT_TUNING.dashSpeed / STEP_HZ;
/** How far one dash carries Umbo, in tiles. The real dash's last step moves only what is left of `dashMs`. */
export const DASH_REACH = (DEFAULT_TUNING.dashSpeed * DEFAULT_TUNING.dashMs) / 1000;
const DASH_OUT_AT = 90;
const DASH_BACK_AT = 200;
const JUMP_AT = 60;
const RISE_STEPS = 48;
const RISE_TILES = 4;
const GLIDE_SPEED = DEFAULT_TUNING.maxFallSpeed * GLIDE_FALL;
const LAND_AT = JUMP_AT + RISE_STEPS + Math.ceil(RISE_TILES / (GLIDE_SPEED / STEP_HZ));

export interface DemoFrame {
  /** Umbo's feet, in tiles from where the demo begins, one step before `current`. */
  readonly previous: Player;
  readonly current: Player;
  readonly input: InputFrame;
  readonly gliding: boolean;
  /** Whether the card's key cap shows pressed on this step. */
  readonly pressed: boolean;
}

/**
 * The card's own little stage for each power, in tiles from where the demo begins: what its window frames, and the
 * ledge Umbo stands on, whose ends show inside the window and whose underside drops out of it.
 */
export interface DemoStage {
  readonly view: Rect;
  readonly floor: Rect;
}

/** The floors are whole tiles, since the rock's field bakes on a grid of quarter tiles. */
export const DEMO_STAGES: Readonly<Record<Power, DemoStage>> = {
  dash: {
    view: { left: -1.4, right: DASH_REACH + 1.4, bottom: -1, top: 2.4 },
    floor: { left: -1, right: Math.ceil(DASH_REACH) + 1, bottom: -3, top: 0 },
  },
  glide: {
    view: { left: -2.2, right: 2.2, bottom: -1, top: 5.8 },
    floor: { left: -2, right: 2, bottom: -3, top: 0 },
  },
};

const grounded = (x: number): Player => ({ pos: { x, y: 0 }, vel: { x: 0, y: 0 }, mode: { kind: 'grounded' } });

function dashAt(start: number, side: Side, from: number, step: number): Player {
  const moved = Math.min(DASH_STEPS, step - start + 1);
  return {
    pos: { x: from + side * Math.min(DASH_REACH, moved * DASH_TILES_PER_STEP), y: 0 },
    vel: { x: side * DEFAULT_TUNING.dashSpeed, y: 0 },
    mode: { kind: 'dash', side, steps: step - start, sinceGround: 0, bufferedJump: null, fallFrom: 0 },
  };
}

/** Out to the right and back, so the loop ends where it began. */
function dashPlayer(step: number): Player {
  if (step < DASH_OUT_AT) return grounded(0);
  if (step < DASH_OUT_AT + DASH_STEPS) return dashAt(DASH_OUT_AT, 1, 0, step);
  if (step < DASH_BACK_AT) return grounded(DASH_REACH);
  if (step < DASH_BACK_AT + DASH_STEPS) return dashAt(DASH_BACK_AT, -1, DASH_REACH, step);
  return grounded(0);
}

function glidePlayer(step: number): Player {
  if (step < JUMP_AT || step >= LAND_AT) return grounded(0);
  const since = step - JUMP_AT;
  const rising = since < RISE_STEPS;
  const t = Math.min(1, since / RISE_STEPS);
  const y = rising ? RISE_TILES * (1 - (1 - t) ** 2) : Math.max(0, RISE_TILES - (since - RISE_STEPS) * (GLIDE_SPEED / STEP_HZ));
  const vy = rising ? (2 * RISE_TILES * (1 - t) * STEP_HZ) / RISE_STEPS : -GLIDE_SPEED;
  return {
    pos: { x: 0, y },
    vel: { x: 0, y: vy },
    mode: { kind: 'airborne', origin: { via: 'jump' }, steps: since, bufferedJump: null, fallFrom: RISE_TILES },
  };
}

const playerAt = (power: Power, step: number): Player => (power === 'dash' ? dashPlayer(step) : glidePlayer(step));

/** One step of the looping demo, `step` from 0 up to `DEMO_STEPS`. Pure, so the animator it drives stays the sim's own. */
export function demoFrame(power: Power, step: number): DemoFrame {
  const at = ((step % DEMO_STEPS) + DEMO_STEPS) % DEMO_STEPS;
  const previous = playerAt(power, (at + DEMO_STEPS - 1) % DEMO_STEPS);
  const current = playerAt(power, at);
  if (power === 'dash') {
    const press = at === DASH_OUT_AT || at === DASH_BACK_AT;
    const held = [DASH_OUT_AT, DASH_BACK_AT].some((start) => at >= start && at < start + DASH_STEPS);
    return { previous, current, input: { ...IDLE_FRAME, dashPressed: press, dashHeld: held }, gliding: false, pressed: held };
  }
  const held = at >= JUMP_AT && at < LAND_AT;
  const gliding = held && current.mode.kind === 'airborne' && current.vel.y <= 0;
  return { previous, current, input: { ...IDLE_FRAME, jumpPressed: at === JUMP_AT, jumpHeld: held }, gliding, pressed: held };
}
