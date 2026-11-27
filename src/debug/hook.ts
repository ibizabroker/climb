import type { ColumnViewport } from '../render/layout';

const MAX_SAMPLES = 1200;

export interface PerfSamples {
  frameMs: number[];
  workMs: number[];
  stepMs: number[];
  maxStepsPerFrame: number;
}

export interface ClimbState {
  tick: number;
  viewport: ColumnViewport;
}

export interface ClimbDebug {
  getState: () => ClimbState;
  perf: () => PerfSamples;
}

declare global {
  interface Window {
    __climb?: ClimbDebug;
  }
}

export interface DebugRecorder {
  recordFrame: (frameMs: number, workMs: number, steps: number) => void;
  recordStep: (stepMs: number) => void;
}

function push(buffer: number[], value: number): void {
  buffer.push(value);
  if (buffer.length > MAX_SAMPLES) buffer.shift();
}

export function installDebugHook(getState: () => ClimbState): DebugRecorder {
  const samples: PerfSamples = { frameMs: [], workMs: [], stepMs: [], maxStepsPerFrame: 0 };

  window.__climb = {
    getState: () => structuredClone(getState()),
    perf: () => ({
      frameMs: [...samples.frameMs],
      workMs: [...samples.workMs],
      stepMs: [...samples.stepMs],
      maxStepsPerFrame: samples.maxStepsPerFrame,
    }),
  };

  return {
    recordFrame(frameMs, workMs, steps) {
      samples.maxStepsPerFrame = Math.max(samples.maxStepsPerFrame, steps);
      push(samples.frameMs, frameMs);
      push(samples.workMs, workMs);
    },
    recordStep(stepMs) {
      push(samples.stepMs, stepMs);
    },
  };
}
