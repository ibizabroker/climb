import { STEP_HZ, STEP_SECONDS } from '../sim/types';

export { STEP_HZ, STEP_SECONDS };
export const MAX_CATCH_UP_STEPS = 8;

const STEP_MS = STEP_SECONDS * 1000;

export interface LoopDeps {
  /** `stepTime` is the end of the time this step stands for, on the clock of `now`. */
  step: (stepTime: number) => void;
  render: (alpha: number) => void;
  now: () => number;
}

export interface Loop {
  frame: () => number;
}

export function createLoop({ step, render, now }: LoopDeps): Loop {
  let last = now();
  let origin = last;
  let stepsSinceOrigin = 0;
  const simulatedTo = () => origin + stepsSinceOrigin * STEP_MS;

  return {
    frame() {
      const t = now();
      if (t < last) origin -= last - t;
      last = t;

      let steps = 0;
      while (origin + (stepsSinceOrigin + 1) * STEP_MS <= t && steps < MAX_CATCH_UP_STEPS) {
        stepsSinceOrigin++;
        step(simulatedTo());
        steps++;
      }
      const stillBehind = origin + (stepsSinceOrigin + 1) * STEP_MS <= t;
      if (stillBehind) {
        origin = t;
        stepsSinceOrigin = 0;
      }

      render((t - simulatedTo()) / STEP_MS);
      return steps;
    },
  };
}
