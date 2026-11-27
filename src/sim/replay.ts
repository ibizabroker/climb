import { spawnPlayer, stepPlayer } from './player';
import type { Tuning } from './tuning';
import type { InputFrame, Player, Vec2 } from './types';
import type { World } from './world';

/** Everything `stepPlayer` reads, so the same replay always yields the same run. */
export interface Replay {
  readonly tuning: Tuning;
  readonly spawn: Vec2;
  /** One frame per simulation step, starting from `spawn`. */
  readonly frames: readonly InputFrame[];
}

export interface ReplayRecorder {
  readonly push: (frame: InputFrame) => void;
  readonly length: () => number;
  readonly finish: () => Replay;
}

export function recordReplay(world: World, tuning: Tuning): ReplayRecorder {
  const snapshot = { ...tuning };
  const frames: InputFrame[] = [];
  return {
    push: (frame) => {
      frames.push(frame);
    },
    length: () => frames.length,
    finish: () => ({ tuning: snapshot, spawn: world.spawn, frames: [...frames] }),
  };
}

/** `trace[i]` is the player after `frames[i]`. The replay's own spawn overrides the world's. */
export function playReplay(replay: Replay, world: World): Player[] {
  const replayWorld: World = { solids: world.solids, spawn: replay.spawn };
  const trace: Player[] = [];
  let player = spawnPlayer(replayWorld);
  for (const frame of replay.frames) {
    player = stepPlayer(player, frame, replayWorld, replay.tuning);
    trace.push(player);
  }
  return trace;
}
