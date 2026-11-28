import { UMBO } from '../art/umbo/spec';
import { STEP_HZ } from '../sim/types';

const B = UMBO.motion.eyes.blink;
const CLOSE = B.closeMs / 1000;
const HOLD = B.holdMs / 1000;
const OPEN = B.openMs / 1000;
const DONE_STEPS = Math.ceil((CLOSE + HOLD + OPEN) * STEP_HZ);

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function openAt(steps: number): number {
  const t = steps / STEP_HZ;
  if (t >= CLOSE + HOLD + OPEN) return 1;
  if (t < CLOSE) return 1 + (B.minOpen - 1) * (t / CLOSE);
  if (t < CLOSE + HOLD) return B.minOpen;
  return B.minOpen + (1 - B.minOpen) * ((t - CLOSE - HOLD) / OPEN);
}

export interface Blink {
  /** Advances one simulation step and returns how open the eyes are, 1 open. `squeeze` starts a blink now. */
  readonly step: (squeeze: boolean) => number;
}

/** Blinks at random gaps drawn from `seed`, so the same seed blinks on the same steps. */
export function createBlink(seed: number): Blink {
  const random = mulberry32(seed);
  const nextGap = (): number =>
    Math.round(((B.everyMs[0] + (B.everyMs[1] - B.everyMs[0]) * random()) * STEP_HZ) / 1000);
  let sinceStart = DONE_STEPS;
  let untilNext = nextGap();
  return {
    step(squeeze) {
      sinceStart++;
      untilNext--;
      if (untilNext <= 0) {
        sinceStart = 0;
        untilNext = nextGap();
      } else if (squeeze) {
        sinceStart = 0;
      }
      return openAt(sinceStart);
    },
  };
}
