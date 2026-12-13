import { DEFAULT_WORLD, WORLD_ABOVE, type WorldId } from '../level/worlds';
import type { RunEvent } from '../sim/events';
import type { FrameRow } from '../sim/replay-frames';
import type { RunMode, RunState } from '../sim/run-types';
import type { InputFrame } from '../sim/types';
import { clockOutlivesDeath, LADDER, type Splits } from '../store/climbs';
import type { Recording } from '../store/recording';
import { chainSteps, MAX_RUN_STEPS, SIM_VERSION, UPLOAD_VERSION, type BiomeSplits, type PieceLink, type RunChain, type RunUpload } from './contract';

/** What the board counts besides the time, across every piece of the chain. */
export interface Tally {
  readonly deaths: number;
  readonly collectibles: number;
}

/**
 * The chain of the climb in progress on this page, in one biome. The game feeds it every step it simulates and tells
 * it of each Restart. The pieces before this page's come from the stored `Recording`.
 */
export interface ChainRecorder {
  /** One step of the run: its input, the run after it, and the step's events. */
  readonly step: (frame: InputFrame, run: RunState, events: readonly RunEvent[]) => void;
  /** Restart from the pause menu. */
  readonly restart: () => void;
  /** The chain to store with a save at `steps` on the biome's clock, or null once a frame followed the biome's finish. */
  readonly recording: (steps: number) => Recording | null;
  readonly tally: () => Tally;
  /** The whole run, or null when the chain did not reach the crown or is longer than the board takes. */
  readonly upload: (splits: BiomeSplits) => RunUpload | null;
}

type Rows = FrameRow[];

/** A new chain from New Climb at the bottom of the climb. */
export const newChain = (mode: RunMode): ChainRecorder =>
  createRecorder(DEFAULT_WORLD, { mode, first: [], rest: [] }, { deaths: 0, collectibles: 0 });

/** The stored chain, with a new piece that follows it by `link` into `world`. */
export const followChain = (recording: Recording, link: PieceLink, world: WorldId): ChainRecorder =>
  createRecorder(world, { ...recording.chain, rest: [...recording.chain.rest, { link, frames: [] }] }, recording);

/**
 * How a run that resumes from a save in `world` at `steps` follows the stored chain, or null when the chain does not
 * end where the save does. A save on a biome's arrival, before its first step, follows a finish through the gate.
 */
export function saveLink(recording: Recording, world: WorldId, steps: number): PieceLink | null {
  if (recording.chain.mode !== 'normal') return null;
  if (recording.finished) return WORLD_ABOVE[recording.world] === world && steps === 0 ? 'gate' : null;
  return recording.world === world && recording.steps === steps ? 'continue' : null;
}

/** Whether a run that arrives in `world` through a gate follows the stored chain. */
export const arrives = (recording: Recording, world: WorldId, mode: RunMode): boolean =>
  recording.chain.mode === mode && recording.finished && WORLD_ABOVE[recording.world] === world;

/** The splits in the order of the ladder, as the board holds them. */
export function biomeSplits(splits: Splits): BiomeSplits {
  const [biome1 = 0, biome2 = 0, biome3 = 0] = LADDER.map((world) => splits[world] ?? 0);
  return [biome1, biome2, biome3];
}

const flag = (on: boolean): 0 | 1 => (on ? 1 : 0);

const sameInput = (row: FrameRow, frame: InputFrame): boolean =>
  row[1] === frame.move &&
  row[2] === flag(frame.jumpHeld) &&
  row[3] === flag(frame.jumpPressed) &&
  row[4] === flag(frame.dashHeld) &&
  row[5] === flag(frame.dashPressed);

function createRecorder(world: WorldId, chain: RunChain, tally: Tally): ChainRecorder {
  const mode = chain.mode;
  let first: Rows = [...chain.first];
  let rest = chain.rest.map(({ link, frames }) => ({ link, frames: [...frames] }));
  let deaths = tally.deaths;
  let collectibles = tally.collectibles;
  let finished = false;
  let broken = false;
  const live = (): Rows => rest.at(-1)?.frames ?? first;
  /** A Gamer death or Restart in Biome 1 begins the climb again, so the chain does too. */
  const beginsAgain = mode === 'gamer' && !clockOutlivesDeath(world);
  const begin = (): void => {
    first = [];
    rest = [];
    deaths = 0;
    collectibles = 0;
  };
  const snapshot = (): RunChain => ({ mode, first: [...first], rest: rest.map(({ link, frames }) => ({ link, frames: [...frames] })) });

  return {
    step: (frame, run, events) => {
      if (finished) broken = true;
      const rows = live();
      const last = rows.at(-1);
      if (last && sameInput(last, frame)) rows[rows.length - 1] = [last[0] + 1, last[1], last[2], last[3], last[4], last[5]];
      else rows.push([1, frame.move, flag(frame.jumpHeld), flag(frame.jumpPressed), flag(frame.dashHeld), flag(frame.dashPressed)]);
      for (const event of events) {
        if (event.kind === 'died') deaths++;
        if (event.kind === 'respawned' && beginsAgain) begin();
        if (event.kind === 'biomeFinished') {
          finished = true;
          collectibles += run.taken.filter(Boolean).length;
        }
      }
    },
    restart: () => {
      if (beginsAgain) begin();
      else rest.push({ link: 'restart', frames: [] });
    },
    recording: (steps) => (broken ? null : { chain: snapshot(), world, steps, finished, deaths, collectibles }),
    tally: () => ({ deaths, collectibles }),
    upload: (splits) => {
      const whole = snapshot();
      if (broken || !finished || chainSteps(whole) > MAX_RUN_STEPS) return null;
      return { v: UPLOAD_VERSION, sim: SIM_VERSION, claimed: { splits, deaths, collectibles }, chain: whole };
    },
  };
}
