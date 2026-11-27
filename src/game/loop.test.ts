import { describe, expect, it } from 'vitest';
import { createLoop, MAX_CATCH_UP_STEPS, STEP_SECONDS } from './loop';

function harness() {
  let clock = 0;
  let steps = 0;
  const alphas: number[] = [];
  const stepTimes: number[] = [];
  const loop = createLoop({
    step: (stepTime) => {
      steps++;
      stepTimes.push(stepTime);
    },
    render: (alpha) => {
      alphas.push(alpha);
    },
    now: () => clock,
  });
  return {
    advance(ms: number) {
      clock += ms;
      return loop.frame();
    },
    get steps() {
      return steps;
    },
    alphas,
    stepTimes,
  };
}

const STEP_MS = STEP_SECONDS * 1000;

describe('createLoop', () => {
  it('runs at most 8 steps after a 1 second gap', () => {
    const h = harness();
    const ran = h.advance(1000);
    expect(ran).toBe(MAX_CATCH_UP_STEPS);
    expect(h.steps).toBe(8);
  });

  it('does not repay the dropped time on the next frame', () => {
    const h = harness();
    h.advance(1000);
    const ran = h.advance(STEP_SECONDS * 1000);
    expect(ran).toBe(1);
  });

  it('runs 120 steps over 1 second of 16.7 ms frames', () => {
    const h = harness();
    for (let i = 0; i < 60; i++) h.advance(16.7);
    expect(Math.abs(h.steps - 120)).toBeLessThanOrEqual(1);
  });

  it('runs 120 steps over 1 second of 8.33 ms frames', () => {
    const h = harness();
    for (let i = 0; i < 120; i++) h.advance(1000 / 120);
    expect(Math.abs(h.steps - 120)).toBeLessThanOrEqual(1);
  });

  it('passes an interpolation alpha in [0, 1) to render on every frame', () => {
    const h = harness();
    h.advance(3);
    h.advance(12.5);
    h.advance(1000);
    expect(h.alphas).toHaveLength(3);
    for (const alpha of h.alphas) {
      expect(alpha).toBeGreaterThanOrEqual(0);
      expect(alpha).toBeLessThan(1);
    }
    expect(h.alphas[0]).toBeCloseTo(3 / (STEP_SECONDS * 1000), 6);
  });

  it('gives each step the end of the slice of time it stands for', () => {
    const h = harness();
    h.advance(STEP_MS * 3.5);
    h.advance(STEP_MS);
    expect(h.stepTimes).toEqual([STEP_MS, STEP_MS * 2, STEP_MS * 3, STEP_MS * 4]);
  });

  it('never gives a step a time later than the frame that runs it', () => {
    const h = harness();
    let clock = 0;
    for (const gap of [3, 12.5, 40, 7, 1000, 9, 16.7]) {
      const before = h.stepTimes.length;
      clock += gap;
      h.advance(gap);
      for (const stepTime of h.stepTimes.slice(before)) {
        expect(stepTime).toBeLessThanOrEqual(clock);
      }
    }
    expect(h.stepTimes).toEqual([...h.stepTimes].sort((a, b) => a - b));
  });

  it('restarts step times from the frame time after it drops time', () => {
    const h = harness();
    h.advance(1000);
    h.advance(STEP_MS);
    expect(h.stepTimes.at(-1)).toBe(1000 + STEP_MS);
  });

  it('ignores a clock that moves backwards', () => {
    const h = harness();
    h.advance(20);
    const before = h.steps;
    expect(h.advance(-50)).toBe(0);
    expect(h.steps).toBe(before);
  });
});
