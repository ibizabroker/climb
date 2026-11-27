import { describe, expect, it } from 'vitest';
import { createIntents, type Button } from '../input/intents';
import { spawnPlayer } from '../sim/player';
import { script, simulate } from '../sim/testkit';
import type { InputFrame, Rect } from '../sim/types';
import type { World } from '../sim/world';
import { createLoop, STEP_SECONDS } from './loop';

const STEP_MS = STEP_SECONDS * 1000;
const STEPS = 96;

interface KeyEvent {
  readonly at: number;
  readonly button: Button;
  readonly down: boolean;
}

const everyNthStep = (n: number) =>
  Array.from({ length: (STEPS + 8) / n }, (_, i) => (i + 1) * n * STEP_MS);

function unevenFrames(seed: number): number[] {
  let state = seed;
  const random = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
  const times: number[] = [];
  for (let t = 0; t < (STEPS + 8) * STEP_MS; t += 3 + random() * 57) times.push(t);
  return times;
}

/** Runs the loop at `frameTimes`. Each key event reaches intents before the first frame after it, as in a browser. */
function play(timeline: readonly KeyEvent[], frameTimes: readonly number[]): InputFrame[] {
  let clock = 0;
  const intents = createIntents();
  const frames: InputFrame[] = [];
  const loop = createLoop({
    step: (stepTime) => frames.push(intents.sampleFrame(stepTime)),
    render: () => {},
    now: () => clock,
  });

  let delivered = 0;
  for (const frameTime of frameTimes) {
    clock = frameTime;
    for (; delivered < timeline.length; delivered++) {
      const event = timeline[delivered]!;
      if (event.at > frameTime) break;
      if (event.down) intents.hold(event.button, 'key', event.at);
      else intents.release(event.button, 'key', event.at);
    }
    loop.frame();
  }
  return frames.slice(0, STEPS);
}

const PACINGS: ReadonlyArray<readonly [string, readonly number[]]> = [
  ['60 fps', everyNthStep(2)],
  ['30 fps', everyNthStep(4)],
  ['15 fps', everyNthStep(8)],
  ['uneven frames of 3 to 60 ms', unevenFrames(7)],
];

const FLOOR: Rect = { left: 0, bottom: 0, right: 40, top: 1 };
const FLAT: World = { solids: [FLOOR], spawn: { x: 20, y: 1 } };
const apexOf = (frames: readonly InputFrame[]) =>
  Math.max(...simulate(spawnPlayer(FLAT), frames, FLAT).map((p) => p.pos.y)) - FLAT.spawn.y;

describe('key events through createLoop and createIntents', () => {
  const stepAfter = (ms: number) => Math.ceil(ms / STEP_MS);

  describe('a 30 ms jump tap', () => {
    const down = 100.3;
    const up = 130.3;
    const tap: KeyEvent[] = [
      { at: down, button: 'jump', down: true },
      { at: up, button: 'jump', down: false },
    ];
    const idleSteps = stepAfter(down) - 1;
    const heldSteps = stepAfter(up) - stepAfter(down);
    const expected = script(
      { steps: idleSteps },
      { steps: heldSteps, jump: true },
      { steps: STEPS - idleSteps - heldSteps },
    );

    it.each(PACINGS)('holds jump on the same steps at %s', (_, frameTimes) => {
      expect(play(tap, frameTimes)).toEqual(expected);
    });

    it.each(PACINGS)('reaches the same apex at %s', (_, frameTimes) => {
      expect(apexOf(play(tap, frameTimes))).toBe(apexOf(expected));
    });
  });

  it.each(PACINGS)('starts and stops a run on the same steps at %s', (_, frameTimes) => {
    const down = 50.1;
    const up = 400.7;
    const frames = play(
      [
        { at: down, button: 'right', down: true },
        { at: up, button: 'right', down: false },
      ],
      frameTimes,
    );
    const idleSteps = stepAfter(down) - 1;
    const runSteps = stepAfter(up) - stepAfter(down);
    expect(frames).toEqual(
      script({ steps: idleSteps }, { steps: runSteps, move: 1 }, { steps: STEPS - idleSteps - runSteps }),
    );
  });

  it.each(PACINGS)('turns a tap shorter than one step into one pressed frame at %s', (_, frameTimes) => {
    const frames = play(
      [
        { at: 101, button: 'jump', down: true },
        { at: 103, button: 'jump', down: false },
      ],
      frameTimes,
    );
    const idleSteps = stepAfter(101) - 1;
    expect(frames).toEqual(
      script({ steps: idleSteps }, { steps: 1, jump: true }, { steps: STEPS - idleSteps - 1 }),
    );
  });
});
