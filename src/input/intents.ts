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

export function createIntents(): Intents {
  const holders: Record<Button, Set<string>> = {
    left: new Set(),
    right: new Set(),
    jump: new Set(),
  };
  let jumpLatched = false;
  let newestDirection: -1 | 1 = 1;

  return {
    hold(button, id) {
      const set = holders[button];
      if (set.has(id)) return;
      set.add(id);
      if (button === 'jump') jumpLatched = true;
      else newestDirection = button === 'left' ? -1 : 1;
    },
    release(button, id) {
      holders[button].delete(id);
    },
    releaseAll() {
      for (const set of Object.values(holders)) set.clear();
    },
    sampleFrame() {
      const jumpPressed = jumpLatched;
      jumpLatched = false;

      const left = holders.left.size > 0;
      const right = holders.right.size > 0;
      const move = left && right ? newestDirection : left ? -1 : right ? 1 : 0;
      const tappedAndReleasedSinceLastSample = jumpPressed && holders.jump.size === 0;
      const jumpHeld = holders.jump.size > 0 || tappedAndReleasedSinceLastSample;
      return { move, jumpHeld, jumpPressed };
    },
  };
}
