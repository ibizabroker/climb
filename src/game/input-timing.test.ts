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

  describe('when the loop drops time', () => {
    const COMPARED_STEPS = 64;
    const sixtyFps = Array.from({ length: 120 }, (_, i) => (i + 1) * 2 * STEP_MS);
    const tenFps = Array.from({ length: 20 }, (_, i) => (i + 1) * 100);
    const hitchAfter = (lastFrame: number, ms: number) => [
      ...sixtyFps.filter((t) => t <= lastFrame),
      ...sixtyFps.map((t) => lastFrame + ms + t - sixtyFps[0]!),
    ];
    const tapAt = (down: number, ms: number): KeyEvent[] => [
      { at: down, button: 'jump', down: true },
      { at: down + ms, button: 'jump', down: false },
    ];
    const isIdle = (frame: InputFrame) => frame.move === 0 && !frame.jumpHeld;
    const sinceFirstInput = (frames: readonly InputFrame[]) => {
      const first = frames.findIndex((frame) => !isIdle(frame));
      return frames.slice(first, first + COMPARED_STEPS);
    };

    it('keeps a tap that falls in the time dropped by one 120 ms frame', () => {
      const lastFrameBeforeHitch = 4 * STEP_MS;
      const tap = tapAt(100.3, 30);
      expect(play(tap, hitchAfter(lastFrameBeforeHitch, 120))).toEqual(play(tap, sixtyFps));
    });

    it('stops delaying input once the replayed tap is released', () => {
      const lastFrameBeforeHitch = 4 * STEP_MS;
      const hitchEnd = lastFrameBeforeHitch + 120;
      const stepsRunByHitchEnd = 4 + 8;
      const secondPress = 500.3;
      const frames = play(
        [...tapAt(100.3, 30), { at: secondPress, button: 'jump', down: true }],
        hitchAfter(lastFrameBeforeHitch, 120),
      );
      const stepOfSecondPress = stepsRunByHitchEnd + Math.ceil((secondPress - hitchEnd) / STEP_MS);
      const pressed = frames.map((frame) => frame.jumpPressed);
      expect(pressed.lastIndexOf(true)).toBe(stepOfSecondPress - 1);
    });

    const tapStarts = Array.from({ length: 24 }, (_, i) => 140.3 + i * 5);
    it.each(tapStarts)('holds a 30 ms tap from %f ms for the same steps at 10 fps', (down) => {
      const tap = tapAt(down, 30);
      expect(sinceFirstInput(play(tap, tenFps))).toEqual(sinceFirstInput(play(tap, sixtyFps)));
    });

    it('holds a 45 ms tap that spans all of the dropped time for the same steps at 10 fps', () => {
      const tap = tapAt(160.3, 45);
      expect(sinceFirstInput(play(tap, tenFps))).toEqual(sinceFirstInput(play(tap, sixtyFps)));
    });

    it('runs for the same steps at 10 fps', () => {
      const runKeys: KeyEvent[] = [
        { at: 50.1, button: 'right', down: true },
        { at: 400.7, button: 'right', down: false },
      ];
      expect(play(runKeys, tenFps)).toEqual(play(runKeys, sixtyFps));
    });

    it.each([
      ['after', 1100.3],
      ['near the end of', 1098.3],
    ])('lands a press %s an idle second of dropped time on the next step', (_, down) => {
      const lastFrameBeforeHitch = 12 * STEP_MS;
      const stepsBeforePress = 12 + 8;
      const frames = play(
        [{ at: down, button: 'jump', down: true }],
        hitchAfter(lastFrameBeforeHitch, 1000),
      );
      expect(frames.findIndex((frame) => frame.jumpPressed)).toBe(stepsBeforePress);
    });
  });
});
