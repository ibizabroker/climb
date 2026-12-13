import { stepRun } from './run.js';
import { startRun, type RunStart, type RunState } from './run-types.js';
import type { Tuning } from './tuning.js';
import type { InputFrame } from './types.js';
import type { World } from './world.js';

/** Everything `stepRun` reads besides the world itself, so the same replay always yields the same run. */
export interface Replay {
  /** The id of the world the run happens in. */
  readonly world: string;
  readonly tuning: Tuning;
  readonly start: RunStart;
  /** One frame per simulation step. */
  readonly frames: readonly InputFrame[];
}

export interface ReplayRecorder {
  readonly push: (frame: InputFrame) => void;
  readonly length: () => number;
  readonly finish: () => Replay;
}

export function recordReplay(world: string, start: RunStart, tuning: Tuning): ReplayRecorder {
  const snapshot = { ...tuning };
  const frames: InputFrame[] = [];
  return {
    push: (frame) => {
      frames.push(frame);
    },
    length: () => frames.length,
    finish: () => ({ world, tuning: snapshot, start, frames: [...frames] }),
  };
}

/** `trace[i]` is the run after `frames[i]`. `world` is the world that `replay.world` names. */
export function playReplay(replay: Replay, world: World): RunState[] {
  const trace: RunState[] = [];
  let run = startRun(world, replay.start);
  for (const frame of replay.frames) {
    run = stepRun(run, frame, world, replay.tuning);
    trace.push(run);
  }
  return trace;
}
