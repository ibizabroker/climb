import { describe, expect, it } from 'vitest';
import { createLoop, STEP_SECONDS } from '../game/loop';
import { script } from '../sim/testkit';
import { IDLE_FRAME, type InputFrame } from '../sim/types';
import { createIntents } from './intents';
import { createInputScript, type ScriptedInput } from './script';

const STEP_MS = STEP_SECONDS * 1000;

function run(steps: number, frameMs: number, schedule: (tick: number) => ScriptedInput[] | null) {
  let clock = 0;
  let tick = 0;
  const intents = createIntents();
  const inputScript = createInputScript(intents);
  const frames: InputFrame[] = [];
  const loop = createLoop({
    step: (stepTime) => {
      inputScript.feed(tick, stepTime);
      frames.push(intents.sampleFrame(stepTime));
      tick++;
    },
    render: () => {},
    now: () => clock,
  });
  while (tick < steps) {
    const events = schedule(tick);
    if (events) inputScript.schedule(events, tick);
    clock += frameMs;
    loop.frame();
  }
  return frames.slice(0, steps);
}

const once = (events: ScriptedInput[]) => {
  let sent = false;
  return () => {
    if (sent) return null;
    sent = true;
    return events;
  };
};

describe('createInputScript', () => {
  const tapAndRun: ScriptedInput[] = [
    { step: 0, button: 'right', down: true },
    { step: 5, button: 'jump', down: true },
    { step: 9, button: 'jump', down: false },
    { step: 20, button: 'right', down: false },
  ];
  const expected = script(
    { steps: 5, move: 1 },
    { steps: 4, move: 1, jump: true },
    { steps: 11, move: 1 },
    { steps: 4 },
  );

  it.each([STEP_MS, 16.7, 33.4, 61, 100])(
    'lands each event on its step with frames %f ms apart',
    (frameMs) => {
      expect(run(24, frameMs, once(tapAndRun))).toEqual(expected);
    },
  );

  it('counts steps from the tick it was scheduled at', () => {
    const frames = run(40, STEP_MS, (tick) =>
      tick === 30 ? [{ step: 2, button: 'jump', down: true }] : null,
    );
    expect(frames.findIndex((frame) => frame.jumpPressed)).toBe(32);
  });

  it('turns a press and release on one step into one pressed frame', () => {
    const frames = run(
      6,
      STEP_MS,
      once([
        { step: 3, button: 'jump', down: true },
        { step: 3, button: 'jump', down: false },
      ]),
    );
    expect(frames).toEqual(script({ steps: 3 }, { steps: 1, jump: true }, { steps: 2 }));
  });

  it('lands on its step while a key event with a later time waits', () => {
    const intents = createIntents();
    const inputScript = createInputScript(intents);
    intents.hold('right', 'ArrowRight', STEP_MS * 1.5);
    inputScript.schedule([{ step: 0, button: 'jump', down: true }], 0);

    inputScript.feed(0, STEP_MS);
    expect(intents.sampleFrame(STEP_MS)).toEqual({ ...IDLE_FRAME, jumpHeld: true, jumpPressed: true });
    expect(intents.sampleFrame(STEP_MS * 2).move).toBe(1);
  });

  it.each([
    { step: -1, button: 'jump', down: true },
    { step: 1.5, button: 'jump', down: true },
    { step: 0, button: 'Space', down: true },
    { step: 0, button: 'jump', down: 1 },
  ])('rejects %j', (event) => {
    const inputScript = createInputScript(createIntents());
    expect(() => inputScript.schedule([event as unknown as ScriptedInput], 0)).toThrow(TypeError);
  });
});
