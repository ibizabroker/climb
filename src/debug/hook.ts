import type { AudioDebug } from '../audio/engine';
import type { CameraState } from '../game/camera';
import type { PressLatencies } from '../game/press-latency';
import type { ScriptedInput } from '../input/script';
import type { ColumnViewport } from '../render/layout';
import type { LanternId } from '../level/entities';
import type { Pose } from '../rig/pose';
import type { RunEvent } from '../sim/events';
import type { ActivePotion, PotionSpotState, Powers, RunMode, RunPhase, RunState } from '../sim/run-types';
import type { Tuning } from '../sim/tuning';
import type { Body, Player } from '../sim/types';
import type { World } from '../sim/world';
import { completion } from '../store/save';
import type { FilmDebug } from '../ui/film';
import type { Settings } from '../store/settings';
import type { AppState } from '../ui/app';

const MAX_SAMPLES = 1200;
const EVENT_STEPS = 120;

/** The run without its per-entity lists, which the world's size would multiply. */
export interface RunSummary {
  step: number;
  mode: RunMode;
  phase: RunPhase;
  /** The lantern a death respawns at, or null for the level spawn. */
  checkpoint: LanternId | null;
  /** How many lanterns are lit. */
  lit: number;
  powers: Powers;
  potion: ActivePotion | null;
  /** Each potion spot's state, in the world's order. */
  potionSpots: readonly PotionSpotState[];
  /** How many seeds are taken. */
  seeds: number;
  /** Sparks carried and sparks taken, both 0 in a gamer run. */
  sparks: number;
  sparksTaken: number;
  finishedAt: number | null;
  /** Seeds taken over seeds in the world. */
  completion: number;
}

export function runSummary(run: RunState, world: World): RunSummary {
  const normal = run.mode === 'normal' ? run : null;
  const checkpoint = normal?.checkpoint ?? null;
  return {
    step: run.step,
    mode: run.mode,
    phase: run.phase,
    checkpoint: checkpoint === null ? null : (world.entities.lanterns[checkpoint]?.id ?? null),
    lit: normal?.lit.filter(Boolean).length ?? 0,
    powers: run.powers,
    potion: run.potion,
    potionSpots: run.potionSpots,
    seeds: run.taken.filter(Boolean).length,
    sparks: normal?.sparks ?? 0,
    sparksTaken: normal?.sparkTaken.filter(Boolean).length ?? 0,
    finishedAt: run.finishedAt,
    completion: completion(run),
  };
}

export interface LoggedEvent {
  /** The tick of the step the event happened in, as `getState().tick` read before that step. */
  tick: number;
  event: RunEvent;
}

export interface PerfSamples {
  frameMs: number[];
  workMs: number[];
  stepMs: number[];
  stepsPerFrame: number[];
  touchToStepMs: number[];
  handlerToStepMs: number[];
}

export interface ClimbState {
  tick: number;
  viewport: ColumnViewport;
  player: Player;
  run: RunSummary;
  camera: CameraState;
  /** Tiles above the spawn: now, the best so far, and the top of the tower. */
  meter: { height: number; best: number; top: number };
  /** Milliseconds `worldOf` took at load. */
  parseMs: number;
  drawCalls: number;
  triangles: number;
  quality: 'low' | 'high';
  body: Body;
  world: World;
  tuning: Tuning;
  /** Umbo's pose for the latest step. */
  pose: Pose;
  /** The screen shown. The sim steps only in `playing`, so `tick` holds still on every other. */
  app: AppState['kind'];
  /** Steps on the climb's clock across every biome: it holds still through a film. */
  clock: number;
  film: FilmDebug;
  settings: Settings;
  replay: { mode: 'live' | 'recording' | 'playing'; step: number };
}

export interface ClimbDebug {
  /** `events` holds what happened in the last 120 steps, oldest first. */
  getState: () => ClimbState & { events: LoggedEvent[] };
  /** Schedules input by simulation step and returns the tick that step 0 counts from. */
  scriptInput: (events: readonly ScriptedInput[]) => number;
  perf: () => PerfSamples;
  /** Throws on malformed JSON. Starts playing the replay from its spawn. */
  loadReplay: (json: string) => void;
  /** The last recorded or loaded replay as JSON, or null. */
  lastReplay: () => string | null;
  /** Read-only: the audio engine's state, live voices, cues played by event kind, and output level. */
  audio: () => AudioDebug;
}

declare global {
  interface Window {
    __climb?: ClimbDebug;
  }
}

export interface DebugRecorder {
  recordFrame: (frameMs: number, workMs: number, steps: number, stepMs: number) => void;
  recordPressLatency: (latency: PressLatencies) => void;
  recordEvents: (tick: number, events: readonly RunEvent[]) => void;
}

function push(buffer: number[], value: number): void {
  buffer.push(value);
  if (buffer.length > MAX_SAMPLES) buffer.shift();
}

export type DebugSources = Omit<ClimbDebug, 'perf' | 'getState'> & { getState: () => ClimbState };

export function installDebugHook({
  getState,
  scriptInput,
  loadReplay,
  lastReplay,
  audio,
}: DebugSources): DebugRecorder {
  const samples: PerfSamples = { frameMs: [], workMs: [], stepMs: [], stepsPerFrame: [], touchToStepMs: [], handlerToStepMs: [] };

  const events: LoggedEvent[] = [];

  window.__climb = {
    getState: () => structuredClone({ ...getState(), events }),
    scriptInput,
    loadReplay,
    lastReplay,
    audio: () => structuredClone(audio()),
    perf: () => ({
      frameMs: [...samples.frameMs],
      workMs: [...samples.workMs],
      stepMs: [...samples.stepMs],
      touchToStepMs: [...samples.touchToStepMs],
      handlerToStepMs: [...samples.handlerToStepMs],
      stepsPerFrame: [...samples.stepsPerFrame],
    }),
  };

  return {
    recordEvents(tick, stepEvents) {
      for (const event of stepEvents) events.push({ tick, event });
      while (events[0] && events[0].tick <= tick - EVENT_STEPS) events.shift();
    },
    recordPressLatency({ touchToStepMs, handlerToStepMs }) {
      push(samples.touchToStepMs, touchToStepMs);
      push(samples.handlerToStepMs, handlerToStepMs);
    },
    recordFrame(frameMs, workMs, steps, stepMs) {
      push(samples.frameMs, frameMs);
      push(samples.workMs, workMs);
      push(samples.stepsPerFrame, steps);
      push(samples.stepMs, stepMs);
    },
  };
}
