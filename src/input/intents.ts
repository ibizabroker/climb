import { STEP_SECONDS, type InputFrame } from '../sim/types';

const STEP_MS = STEP_SECONDS * 1000;

export const BUTTONS = ['left', 'right', 'jump'] as const;
export type Button = (typeof BUTTONS)[number];

/** An event time for input that is keyed to a step and not to the clock. It is due on the next sample. */
export const ON_NEXT_SAMPLE = Number.NEGATIVE_INFINITY;

/**
 * Writers queue timed events and the simulation reads one frame per step.
 * Every `at` and `stepTime` is in milliseconds on one shared clock, the one
 * behind `performance.now()` and `Event.timeStamp`.
 */
export interface Intents {
  /** `id` names the writer, such as a key code or a pointer, so writers never clear each other. */
  hold: (button: Button, id: string, at: number) => void;
  release: (button: Button, id: string, at: number) => void;
  releaseAll: (at: number) => void;
  /**
   * Applies the events at or before `stepTime`, then reads the frame. One writer's
   * events apply in order of arrival, so an event waits behind an earlier one from
   * its own writer and never behind another writer's. Call exactly once per simulation step.
   *
   * Step times more than one step apart mean the loop dropped the time between.
   * Input that was held or waiting in that time is not dropped with it. Every
   * waiting and later event moves back by the dropped time, less the whole steps
   * that passed with no button held before the first waiting event. The delay
   * ends when no button is held and no event waits.
   */
  sampleFrame: (stepTime: number) => InputFrame;
}

interface Hold {
  readonly button: Button;
  readonly id: string;
}

type InputEvent =
  | ({ readonly kind: 'hold' | 'release'; readonly at: number } & Hold)
  | { readonly kind: 'releaseAll'; readonly at: number };

function newestDirection(oldestFirst: readonly Hold[]): InputFrame['move'] {
  let move: InputFrame['move'] = 0;
  for (const { button } of oldestFirst) {
    if (button !== 'jump') move = button === 'left' ? -1 : 1;
  }
  return move;
}

export function createIntents(): Intents {
  let inArrivalOrder: InputEvent[] = [];
  let oldestFirst: readonly Hold[] = [];
  let jumpLatched = false;
  let previousStepTime: number | null = null;
  let delay = 0;

  function apply(event: InputEvent): void {
    if (event.kind === 'releaseAll') {
      oldestFirst = [];
      return;
    }
    const { button, id } = event;
    const isHeld = oldestFirst.some((h) => h.button === button && h.id === id);
    if (event.kind === 'release') {
      oldestFirst = oldestFirst.filter((h) => h.button !== button || h.id !== id);
    } else if (!isHeld) {
      oldestFirst = [...oldestFirst, { button, id }];
      if (button === 'jump') jumpLatched = true;
    }
  }

  function applyDue(stepTime: number): void {
    if (inArrivalOrder.length === 0) return;
    const waiting: InputEvent[] = [];
    const waitingWriters = new Set<string>();
    let releaseAllWaits = false;
    for (const event of inArrivalOrder) {
      const behindEarlier =
        releaseAllWaits ||
        (event.kind === 'releaseAll' ? waiting.length > 0 : waitingWriters.has(event.id));
      if (!behindEarlier && event.at <= stepTime) {
        apply(event);
        continue;
      }
      waiting.push(event);
      if (event.kind === 'releaseAll') releaseAllWaits = true;
      else waitingWriters.add(event.id);
    }
    inArrivalOrder = waiting;
  }

  function replayInputFromDroppedTime(from: number, until: number): void {
    const dropped = until - from;
    const loopDroppedTime = dropped > STEP_MS / 2;
    if (!loopDroppedTime) return;
    const missed = inArrivalOrder
      .map((event) => event.at)
      .filter((at) => at !== ON_NEXT_SAMPLE && at <= until);
    if (oldestFirst.length === 0 && missed.length === 0) return;

    const idleSteps =
      oldestFirst.length === 0
        ? Math.max(0, Math.ceil((Math.min(...missed) - from) / STEP_MS) - 1)
        : 0;
    const replayed = dropped - idleSteps * STEP_MS;
    inArrivalOrder = inArrivalOrder.map((event) => ({ ...event, at: event.at + replayed }));
    delay += replayed;
  }

  return {
    hold: (button, id, at) =>
      void inArrivalOrder.push({ kind: 'hold', at: at + delay, button, id }),
    release: (button, id, at) =>
      void inArrivalOrder.push({ kind: 'release', at: at + delay, button, id }),
    releaseAll: (at) => void inArrivalOrder.push({ kind: 'releaseAll', at: at + delay }),
    sampleFrame(stepTime) {
      if (previousStepTime !== null) {
        replayInputFromDroppedTime(previousStepTime, stepTime - STEP_MS);
      }
      previousStepTime = stepTime;
      applyDue(stepTime);
      if (inArrivalOrder.length === 0 && oldestFirst.length === 0) delay = 0;

      const jumpPressed = jumpLatched;
      jumpLatched = false;

      const jumpDown = oldestFirst.some((h) => h.button === 'jump');
      const move = newestDirection(oldestFirst);
      const tappedAndReleasedSinceLastSample = jumpPressed && !jumpDown;
      return { move, jumpHeld: jumpDown || tappedAndReleasedSinceLastSample, jumpPressed };
    },
  };
}
