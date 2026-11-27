import { expect, it } from 'vitest';
import { createIntents } from '../input/intents';
import { createPressLatency } from './press-latency';

const STEP_MS = 1000 / 120;

it('measures from the event stamp to the first step whose frame holds the press', () => {
  const intents = createIntents();
  const latency = createPressLatency();
  const stamp = 1000.5;
  intents.hold('right', 'touch:1', stamp);
  latency.pressed(stamp, 1000.9);

  const early = 1000 + STEP_MS - 8;
  expect(intents.sampleFrame(early).move).toBe(0);
  expect(latency.stepped(early, 1001)).toEqual([]);

  const next = early + STEP_MS;
  expect(intents.sampleFrame(next).move).toBe(1);
  expect(latency.stepped(next, 1009)).toEqual([{ touchToStepMs: 1009 - stamp, handlerToStepMs: 1009 - 1000.9 }]);
  expect(latency.stepped(next + STEP_MS, 1017)).toEqual([]);
});

it('reports every press a single step applies', () => {
  const latency = createPressLatency();
  latency.pressed(10, 40);
  latency.pressed(12, 41);
  expect(latency.stepped(20, 45)).toEqual([
    { touchToStepMs: 35, handlerToStepMs: 5 },
    { touchToStepMs: 33, handlerToStepMs: 4 },
  ]);
});
