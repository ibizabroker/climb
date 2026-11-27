import type { CameraState } from '../game/camera';
import type { Fade } from '../game/respawn';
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
  /** Milliseconds from the pointerdown handler of a touch on a button to the step that first read it. */
  inputMs: number[];
}

export interface ClimbState {
  tick: number;
  viewport: ColumnViewport;
  player: Player;
  camera: CameraState;
  /** Tiles above the spawn: now, the best so far, and the top of the tower. */
  meter: { height: number; best: number; top: number };
  fade: Fade;
  /** Milliseconds `worldOf` took at load. */
  parseMs: number;
  drawCalls: number;
  body: Body;
  world: World;
  tuning: Tuning;
  replay: { mode: 'live' | 'recording' | 'playing'; step: number };
}

export interface ClimbDebug {
  getState: () => ClimbState;
  /** Schedules input by simulation step and returns the tick that step 0 counts from. */
  scriptInput: (events: readonly ScriptedInput[]) => number;
  perf: () => PerfSamples;
  /** Throws on malformed JSON. Starts playing the replay from its spawn. */
  loadReplay: (json: string) => void;
  /** The last recorded or loaded replay as JSON, or null. */
  lastReplay: () => string | null;
}

declare global {
  interface Window {
    __climb?: ClimbDebug;
  }
}

export interface DebugRecorder {
  recordFrame: (frameMs: number, workMs: number, steps: number, stepMs: number) => void;
  recordInput: (latencyMs: number) => void;
}

function push(buffer: number[], value: number): void {
  buffer.push(value);
  if (buffer.length > MAX_SAMPLES) buffer.shift();
}

export type DebugSources = Omit<ClimbDebug, 'perf'>;

export function installDebugHook({
  getState,
  scriptInput,
  loadReplay,
  lastReplay,
}: DebugSources): DebugRecorder {
  const samples: PerfSamples = { frameMs: [], workMs: [], stepMs: [], stepsPerFrame: [], inputMs: [] };

  window.__climb = {
    getState: () => structuredClone(getState()),
    scriptInput,
    loadReplay,
    lastReplay,
    perf: () => ({
      frameMs: [...samples.frameMs],
      workMs: [...samples.workMs],
      stepMs: [...samples.stepMs],
      inputMs: [...samples.inputMs],
      stepsPerFrame: [...samples.stepsPerFrame],
    }),
  };

  return {
    recordInput(latencyMs) {
      push(samples.inputMs, latencyMs);
    },
    recordFrame(frameMs, workMs, steps, stepMs) {
      push(samples.frameMs, frameMs);
      push(samples.workMs, workMs);
      push(samples.stepsPerFrame, steps);
      push(samples.stepMs, stepMs);
    },
  };
}
