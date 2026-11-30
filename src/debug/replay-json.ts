import { overlapsSolid } from '../sim/collide';
import { PLAYER_BODY } from '../sim/player';
import type { Replay } from '../sim/replay';
import { DEFAULT_TUNING, inTuningRange, type Tuning } from '../sim/tuning';
import type { InputFrame } from '../sim/types';
import type { World } from '../sim/world';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

/** A frame recorded before the dash existed has no dash fields, and no dash was pressed in it. */
function parseDash(value: unknown): boolean | null {
  if (value === undefined) return false;
  return typeof value === 'boolean' ? value : null;
}

function parseFrame(value: unknown, index: number): InputFrame {
  const dashHeld = isRecord(value) ? parseDash(value['dashHeld']) : null;
  const dashPressed = isRecord(value) ? parseDash(value['dashPressed']) : null;
  if (
    !isRecord(value) ||
    (value['move'] !== -1 && value['move'] !== 0 && value['move'] !== 1) ||
    typeof value['jumpHeld'] !== 'boolean' ||
    typeof value['jumpPressed'] !== 'boolean' ||
    dashHeld === null ||
    dashPressed === null
  ) {
    throw new Error(`replay frame ${index} is not an input frame`);
  }
  return {
    move: value['move'],
    jumpHeld: value['jumpHeld'],
    jumpPressed: value['jumpPressed'],
    dashHeld,
    dashPressed,
  };
}

/** Strict, unlike stored tuning: a defaulted field would silently change the run. */
export function parseReplay(json: string, world: World): Replay {
  const raw: unknown = JSON.parse(json);
  if (!isRecord(raw) || !isRecord(raw['tuning']) || !isRecord(raw['spawn'])) {
    throw new Error('replay needs tuning, spawn, and frames');
  }
  const tuning: Record<string, number> = {};
  for (const key of Object.keys(DEFAULT_TUNING)) {
    const value = raw['tuning'][key];
    if (!inTuningRange(key as keyof Tuning, value)) {
      throw new Error(`replay tuning.${key} is not a number inside the panel range`);
    }
    tuning[key] = value;
  }
  const { x, y } = raw['spawn'];
  if (!isFiniteNumber(x) || !isFiniteNumber(y)) throw new Error('replay spawn is not a point');
  if (overlapsSolid({ x, y }, PLAYER_BODY, world.solids)) {
    throw new Error('replay spawn is inside a solid');
  }
  if (!Array.isArray(raw['frames'])) throw new Error('replay frames is not an array');
  return {
    tuning: tuning as unknown as Tuning,
    spawn: { x, y },
    frames: raw['frames'].map(parseFrame),
  };
}
