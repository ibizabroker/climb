import type { InputFrame } from '../sim/types';

export const BUTTONS = ['left', 'right', 'jump'] as const;
export type Button = (typeof BUTTONS)[number];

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
  /** Applies, in order of arrival, the events at or before `stepTime`, then reads the frame. Call exactly once per simulation step. */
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
  const inArrivalOrder: InputEvent[] = [];
  let oldestFirst: readonly Hold[] = [];
  let jumpLatched = false;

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

  return {
    hold: (button, id, at) => void inArrivalOrder.push({ kind: 'hold', at, button, id }),
    release: (button, id, at) => void inArrivalOrder.push({ kind: 'release', at, button, id }),
    releaseAll: (at) => void inArrivalOrder.push({ kind: 'releaseAll', at }),
    sampleFrame(stepTime) {
      let due = 0;
      while (due < inArrivalOrder.length && inArrivalOrder[due]!.at <= stepTime) due++;
      inArrivalOrder.splice(0, due).forEach(apply);

      const jumpPressed = jumpLatched;
      jumpLatched = false;

      const jumpDown = oldestFirst.some((h) => h.button === 'jump');
      const move = newestDirection(oldestFirst);
      const tappedAndReleasedSinceLastSample = jumpPressed && !jumpDown;
      return { move, jumpHeld: jumpDown || tappedAndReleasedSinceLastSample, jumpPressed };
    },
  };
}
