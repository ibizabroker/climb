import type { Power } from '../level/entities';
import { overlapsSolid } from '../sim/collide';
import { GLIDE_FALL } from '../sim/glide';
import { dashSteps, PLAYER_BODY } from '../sim/player';
import { DEFAULT_TUNING } from '../sim/tuning';
import { IDLE_FRAME, STEP_HZ, type InputFrame, type Player, type Rect, type Side, type Vec2 } from '../sim/types';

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

/** Where the demo's action happens, in tiles from its start: the centre of its light and the room it needs. */
export interface DemoStage {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** The floor under `from`: the highest top at or below his feet in his column, or his own height when there is none. */
function floorUnder(from: Vec2, solids: readonly Rect[]): number {
  const tops = solids.filter((s) => s.left <= from.x && from.x <= s.right && s.top <= from.y + 1e-6).map((s) => s.top);
  return tops.length > 0 ? Math.max(...tops) : from.y;
}

const SEARCH_STEP = 0.1;
const SEARCH_MAX = 8;
/** How far in from a ledge's edge his centre must stay for the dash to look like it stands on the ledge. */
const EDGE_MARGIN = 0.2;

/** How many tiles Umbo can dash from (x, floor) on `side` and stay on the floor and clear of walls. */
function roomOn(x: number, floor: number, side: Side, solids: readonly Rect[]): number {
  const covered = (at: number): boolean => solids.some((s) => s.top === floor && s.left <= at && at <= s.right);
  let room = 0;
  while (room < SEARCH_MAX) {
    const at = x + side * (room + SEARCH_STEP);
    if (!covered(at - EDGE_MARGIN) || !covered(at + EDGE_MARGIN) || overlapsSolid({ x: at, y: floor }, PLAYER_BODY, solids)) break;
    room += SEARCH_STEP;
  }
  return room;
}

/**
 * Where the demo stands: on the floor under Umbo, and for a dash, shifted along it and facing the side that keeps the whole
 * dash on the floor. `preferred` wins when it fits, so the light leans toward the middle of the column.
 */
export function demoPlace(power: Power, from: Vec2, solids: readonly Rect[], preferred: Side): { readonly pos: Vec2; readonly side: Side } {
  const y = floorUnder(from, solids);
  if (power === 'glide') return { pos: { x: from.x, y }, side: preferred };
  const shiftFor = (side: Side): number => Math.min(Math.max(0, DASH_REACH - roomOn(from.x, y, side, solids)), roomOn(from.x, y, -side as Side, solids));
  const side = shiftFor(-preferred as Side) < shiftFor(preferred) ? (-preferred as Side) : preferred;
  return { pos: { x: from.x - side * shiftFor(side), y }, side };
}

export const demoStage = (power: Power, side: Side): DemoStage =>
  power === 'dash' ? { x: (side * DASH_REACH) / 2, y: 1.5, width: 8, height: 5 } : { x: 0, y: 2.25, width: 5, height: 7 };

const grounded = (x: number): Player => ({ pos: { x, y: 0 }, vel: { x: 0, y: 0 }, mode: { kind: 'grounded' } });

function dashAt(start: number, side: Side, from: number, step: number): Player {
  const moved = Math.min(DASH_STEPS, step - start + 1);
  return {
    pos: { x: from + side * Math.min(DASH_REACH, moved * DASH_TILES_PER_STEP), y: 0 },
    vel: { x: side * DEFAULT_TUNING.dashSpeed, y: 0 },
    mode: { kind: 'dash', side, steps: step - start, sinceGround: 0, bufferedJump: null, fallFrom: 0 },
  };
}

function dashPlayer(side: Side, step: number): Player {
  const reach = side * DASH_REACH;
  if (step < DASH_OUT_AT) return grounded(0);
  if (step < DASH_OUT_AT + DASH_STEPS) return dashAt(DASH_OUT_AT, side, 0, step);
  if (step < DASH_BACK_AT) return grounded(reach);
  if (step < DASH_BACK_AT + DASH_STEPS) return dashAt(DASH_BACK_AT, -side as Side, reach, step);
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

const playerAt = (power: Power, side: Side, step: number): Player => (power === 'dash' ? dashPlayer(side, step) : glidePlayer(step));

/** One step of the looping demo, `step` from 0 up to `DEMO_STEPS`. Pure, so the animator it drives stays the sim's own. */
export function demoFrame(power: Power, side: Side, step: number): DemoFrame {
  const at = ((step % DEMO_STEPS) + DEMO_STEPS) % DEMO_STEPS;
  const previous = playerAt(power, side, (at + DEMO_STEPS - 1) % DEMO_STEPS);
  const current = playerAt(power, side, at);
  if (power === 'dash') {
    const press = at === DASH_OUT_AT || at === DASH_BACK_AT;
    const held = [DASH_OUT_AT, DASH_BACK_AT].some((start) => at >= start && at < start + DASH_STEPS);
    return { previous, current, input: { ...IDLE_FRAME, dashPressed: press, dashHeld: held }, gliding: false, pressed: held };
  }
  const held = at >= JUMP_AT && at < LAND_AT;
  const gliding = held && current.mode.kind === 'airborne' && current.vel.y <= 0;
  return { previous, current, input: { ...IDLE_FRAME, jumpPressed: at === JUMP_AT, jumpHeld: held }, gliding, pressed: held };
}
