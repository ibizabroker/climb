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
  /** Applies the events at or before `stepTime`, then reads the frame. Call exactly once per simulation step. */
  sampleFrame: (stepTime: number) => InputFrame;
}

interface Hold {
  readonly button: Button;
  readonly id: string;
}

type InputEvent =
  | ({ readonly kind: 'hold' | 'release'; readonly at: number } & Hold)
  | { readonly kind: 'releaseAll'; readonly at: number };

export function createIntents(): Intents {
  /** Ordered by `at`, and by arrival where times are equal. */
  const queue: InputEvent[] = [];
  /** Oldest first, so the last left or right entry is the direction to follow. */
  let holds: readonly Hold[] = [];
  let jumpLatched = false;

  function enqueue(event: InputEvent): void {
    let index = queue.length;
    while (index > 0 && queue[index - 1]!.at > event.at) index--;
    queue.splice(index, 0, event);
  }

  function apply(event: InputEvent): void {
    if (event.kind === 'releaseAll') {
      holds = [];
      return;
    }
    const { button, id } = event;
    const isHeld = holds.some((h) => h.button === button && h.id === id);
    if (event.kind === 'release') {
      holds = holds.filter((h) => h.button !== button || h.id !== id);
    } else if (!isHeld) {
      holds = [...holds, { button, id }];
      if (button === 'jump') jumpLatched = true;
    }
  }

  return {
    hold: (button, id, at) => enqueue({ kind: 'hold', at, button, id }),
    release: (button, id, at) => enqueue({ kind: 'release', at, button, id }),
    releaseAll: (at) => enqueue({ kind: 'releaseAll', at }),
    sampleFrame(stepTime) {
      let due = 0;
      while (due < queue.length && queue[due]!.at <= stepTime) due++;
      queue.splice(0, due).forEach(apply);

      const jumpPressed = jumpLatched;
      jumpLatched = false;

      let move: InputFrame['move'] = 0;
      let jumpDown = false;
      for (const { button } of holds) {
        if (button === 'jump') jumpDown = true;
        else move = button === 'left' ? -1 : 1;
      }
      const tappedAndReleasedSinceLastSample = jumpPressed && !jumpDown;
      return { move, jumpHeld: jumpDown || tappedAndReleasedSinceLastSample, jumpPressed };
    },
  };
}
