import { STEP_HZ, type InputFrame } from '../sim/types';

type Flag = 0 | 1;

/** A run of equal frames. A held direction is one row for however long it lasts. */
export type FrameRow = readonly [steps: number, move: -1 | 0 | 1, jumpHeld: Flag, jumpPressed: Flag, dashHeld: Flag, dashPressed: Flag];

/** Two hours. A row count is read from a file, and a replay is played one frame per step. */
export const MAX_REPLAY_STEPS = 2 * 60 * 60 * STEP_HZ;

const flag = (on: boolean): Flag => (on ? 1 : 0);

function same(a: InputFrame, b: InputFrame): boolean {
  return (
    a.move === b.move &&
    a.jumpHeld === b.jumpHeld &&
    a.jumpPressed === b.jumpPressed &&
    a.dashHeld === b.dashHeld &&
    a.dashPressed === b.dashPressed
  );
}

export function encodeFrames(frames: readonly InputFrame[]): FrameRow[] {
  const rows: FrameRow[] = [];
  let from = 0;
  frames.forEach((frame, index) => {
    const next = frames[index + 1];
    if (next && same(frame, next)) return;
    const { move, jumpHeld, jumpPressed, dashHeld, dashPressed } = frame;
    rows.push([index + 1 - from, move, flag(jumpHeld), flag(jumpPressed), flag(dashHeld), flag(dashPressed)]);
    from = index + 1;
  });
  return rows;
}

const isFlag = (value: unknown): value is Flag => value === 0 || value === 1;

function isRow(value: unknown): value is FrameRow {
  if (!Array.isArray(value) || value.length !== 6) return false;
  const [steps, move, ...flags]: unknown[] = value;
  const counted = typeof steps === 'number' && Number.isInteger(steps) && steps >= 1;
  return counted && (move === -1 || move === 0 || move === 1) && flags.every(isFlag);
}

/** One frame per step. The frames of a row are one object. */
export function parseFrameRows(value: unknown): InputFrame[] {
  if (!Array.isArray(value)) throw new Error('replay frames is not an array');
  const frames: InputFrame[] = [];
  value.forEach((row: unknown, index) => {
    if (!isRow(row)) throw new Error(`replay frames row ${index} is not [steps, move, jumpHeld, jumpPressed, dashHeld, dashPressed]`);
    const [steps, move, jumpHeld, jumpPressed, dashHeld, dashPressed] = row;
    if (frames.length + steps > MAX_REPLAY_STEPS) throw new Error(`replay is longer than ${MAX_REPLAY_STEPS} steps`);
    const frame: InputFrame = {
      move,
      jumpHeld: jumpHeld === 1,
      jumpPressed: jumpPressed === 1,
      dashHeld: dashHeld === 1,
      dashPressed: dashPressed === 1,
    };
    for (let i = 0; i < steps; i++) frames.push(frame);
  });
  return frames;
}

/**
 * The first step whose jump or dash no key can make, or null. A key goes down only with a press, and a press needs the
 * key up the step before.
 */
export function unpressableStep(frames: readonly InputFrame[]): number | null {
  const faulty = (held: boolean, pressed: boolean, wasHeld: boolean) => (pressed && (wasHeld || !held)) || (held && !wasHeld && !pressed);
  const step = frames.findIndex((f, i) => {
    const prev = frames[i - 1];
    return faulty(f.jumpHeld, f.jumpPressed, prev?.jumpHeld ?? false) || faulty(f.dashHeld, f.dashPressed, prev?.dashHeld ?? false);
  });
  return step === -1 ? null : step;
}
