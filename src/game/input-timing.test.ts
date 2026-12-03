import { describe, expect, it } from 'vitest';
import { createIntents, type Button } from '../input/intents';
import { spawnPlayer } from '../sim/player';
import { script, simulate } from '../sim/testkit';
import type { InputFrame, Rect } from '../sim/types';
import { NO_ENTITIES } from '../level/entities';
import { NO_POWERS } from '../sim/run-types';
import { FALL_LIMIT_TILES, type World } from '../sim/world';
import { createLoop, MAX_CATCH_UP_STEPS, STEP_SECONDS } from './loop';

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
const FLAT: World = {
  solids: [FLOOR],
  spawn: { x: 20, y: 1 },
  fallLimit: FALL_LIMIT_TILES,
  height: 100,
  entities: NO_ENTITIES,
  entry: NO_POWERS,
};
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
    const sixtyFps = Array.from({ length: 120 }, (_, i) => (i + 1) * 2 * STEP_MS);
    const hitchAfter = (lastFrame: number, ms: number) => [
      ...sixtyFps.filter((t) => t <= lastFrame),
      ...sixtyFps.map((t) => lastFrame + ms + t - sixtyFps[0]!),
    ];
    const TEN_FPS_MS = 100;

    it('turns a tap that falls entirely in dropped time into a one-step tap at 10 fps', () => {
      const tenFps = Array.from({ length: 20 }, (_, i) => (i + 1) * TEN_FPS_MS);
      const stepsBeforeTap = 2 * MAX_CATCH_UP_STEPS;
      const frames = play(
        [
          { at: 170.3, button: 'jump', down: true },
          { at: 195.3, button: 'jump', down: false },
        ],
        tenFps,
      );
      expect(frames).toEqual(
        script(
          { steps: stepsBeforeTap },
          { steps: 1, jump: true },
          { steps: STEPS - stepsBeforeTap - 1 },
        ),
      );
    });

    const HELD_MS = 5000;
    const withinAFrame = Array.from({ length: 20 }, (_, i) => HELD_MS + 0.3 + i * 5);

    function lagAfterHeard(
      events: readonly KeyEvent[],
      applied: (frame: InputFrame) => boolean,
    ): number {
      let clock = 0;
      let heardAt = 0;
      let appliedAt: number | null = null;
      let delivered = 0;
      const intents = createIntents();
      const loop = createLoop({
        step: (stepTime) => {
          const frame = intents.sampleFrame(stepTime);
          const allDelivered = delivered === events.length;
          if (appliedAt === null && allDelivered && applied(frame)) appliedAt = clock;
        },
        render: () => {},
        now: () => clock,
      });
      while (appliedAt === null && clock < HELD_MS * 4) {
        clock += TEN_FPS_MS;
        for (; delivered < events.length && events[delivered]!.at <= clock; delivered++) {
          const { at, button, down } = events[delivered]!;
          if (down) intents.hold(button, button, at);
          else intents.release(button, button, at);
          heardAt = clock;
        }
        loop.frame();
      }
      if (appliedAt === null) throw new Error('the input never applied');
      return appliedAt - heardAt;
    }

    it.each(withinAFrame)(
      'applies a jump pressed at %f ms, after holding Right for 5 s at 10 fps, by the next frame',
      (press) => {
        const lag = lagAfterHeard(
          [
            { at: 50.1, button: 'right', down: true },
            { at: press, button: 'jump', down: true },
          ],
          (frame) => frame.jumpPressed,
        );
        expect(lag).toBeLessThanOrEqual(TEN_FPS_MS);
      },
    );

    it.each(withinAFrame)(
      'stops a run released at %f ms, after holding Right for 5 s at 10 fps, by the next frame',
      (release) => {
        const lag = lagAfterHeard(
          [
            { at: 50.1, button: 'right', down: true },
            { at: release, button: 'right', down: false },
          ],
          (frame) => frame.move === 0,
        );
        expect(lag).toBeLessThanOrEqual(TEN_FPS_MS);
      },
    );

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
