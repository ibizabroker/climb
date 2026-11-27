import type { ScriptedInput } from '../input/script';
import type { ColumnViewport } from '../render/layout';
import type { Tuning } from '../sim/tuning';
import type { Body, Player } from '../sim/types';
import type { World } from '../sim/world';

const MAX_SAMPLES = 1200;

export interface PerfSamples {
  frameMs: number[];
  workMs: number[];
  stepMs: number[];
  stepsPerFrame: number[];
}

export interface ClimbState {
  tick: number;
  viewport: ColumnViewport;
  player: Player;
  body: Body;
  world: World;
  tuning: Tuning;
}

export interface ClimbDebug {
  getState: () => ClimbState;
  /** Schedules input by simulation step and returns the tick that step 0 counts from. */
  scriptInput: (events: readonly ScriptedInput[]) => number;
  perf: () => PerfSamples;
}

declare global {
  interface Window {
    __climb?: ClimbDebug;
  }
}

export interface DebugRecorder {
  recordFrame: (frameMs: number, workMs: number, steps: number, stepMs: number) => void;
}

function push(buffer: number[], value: number): void {
  buffer.push(value);
  if (buffer.length > MAX_SAMPLES) buffer.shift();
}

export interface DebugSources {
  getState: () => ClimbState;
  scriptInput: ClimbDebug['scriptInput'];
}

export function installDebugHook({ getState, scriptInput }: DebugSources): DebugRecorder {
  const samples: PerfSamples = { frameMs: [], workMs: [], stepMs: [], stepsPerFrame: [] };

  window.__climb = {
    getState: () => structuredClone(getState()),
    scriptInput,
    perf: () => ({
      frameMs: [...samples.frameMs],
      workMs: [...samples.workMs],
      stepMs: [...samples.stepMs],
      stepsPerFrame: [...samples.stepsPerFrame],
    }),
  };

  return {
    recordFrame(frameMs, workMs, steps, stepMs) {
      push(samples.frameMs, frameMs);
      push(samples.workMs, workMs);
      push(samples.stepsPerFrame, steps);
      push(samples.stepMs, stepMs);
    },
  };
}
