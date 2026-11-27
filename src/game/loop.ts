import { STEP_HZ, STEP_SECONDS } from '../sim/types';

export { STEP_HZ, STEP_SECONDS };
export const MAX_CATCH_UP_STEPS = 8;

const STEP_MS = STEP_SECONDS * 1000;

export interface LoopDeps {
  step: () => void;
  render: (alpha: number) => void;
  now: () => number;
}

export interface Loop {
  frame: () => number;
}

export function createLoop({ step, render, now }: LoopDeps): Loop {
  let last = now();
  let accumulator = 0;

  return {
    frame() {
      const t = now();
      accumulator += Math.max(0, t - last);
      last = t;

      let steps = 0;
      while (accumulator >= STEP_MS && steps < MAX_CATCH_UP_STEPS) {
        step();
        accumulator -= STEP_MS;
        steps++;
      }
      if (accumulator >= STEP_MS) accumulator = 0;

      render(accumulator / STEP_MS);
      return steps;
    },
  };
}
