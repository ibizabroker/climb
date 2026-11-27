import type { InputFrame } from '../sim/types';

export type Button = 'left' | 'right' | 'jump';

export interface Intents {
  /** `id` names the writer, such as a key code or a pointer, so writers never clear each other. */
  hold: (button: Button, id: string) => void;
  release: (button: Button, id: string) => void;
  releaseAll: () => void;
  /** Read exactly once per simulation step. */
  sampleFrame: () => InputFrame;
}

interface Hold {
  readonly button: Button;
  readonly id: string;
}

export function createIntents(): Intents {
  /** Oldest first, so the last left or right entry is the direction to follow. */
  let holds: readonly Hold[] = [];
  let jumpLatched = false;

  return {
    hold(button, id) {
      if (holds.some((h) => h.button === button && h.id === id)) return;
      holds = [...holds, { button, id }];
      if (button === 'jump') jumpLatched = true;
    },
    release(button, id) {
      holds = holds.filter((h) => h.button !== button || h.id !== id);
    },
    releaseAll() {
      holds = [];
    },
    sampleFrame() {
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
