import { BUTTONS, type Button, type Intents } from './intents';

/** One scripted button change. `step` counts simulation steps from the call that schedules it, and step 0 is the next step to run. */
export interface ScriptedInput {
  readonly step: number;
  readonly button: Button;
  readonly down: boolean;
}

export interface InputScript {
  /** `tick` is the number of steps run so far. */
  schedule: (events: readonly ScriptedInput[], tick: number) => void;
  /** Writes the events due on the step that follows `tick` into intents. Call it before that step samples its frame, with the `stepTime` it samples at. */
  feed: (tick: number, stepTime: number) => void;
}

const WRITER = 'script';

function assertScriptedInput(event: ScriptedInput): void {
  const ok =
    Number.isInteger(event.step) &&
    event.step >= 0 &&
    BUTTONS.includes(event.button) &&
    typeof event.down === 'boolean';
  if (!ok) throw new TypeError(`bad scripted input ${JSON.stringify(event)}`);
}

/** Feeds input keyed by simulation step through the writers' path, so each event lands on an exact step at any frame rate. */
export function createInputScript(intents: Intents): InputScript {
  let pending: ReadonlyArray<ScriptedInput & { readonly tick: number }> = [];

  return {
    schedule(events, tick) {
      events.forEach(assertScriptedInput);
      const scheduled = events.map((event) => ({ ...event, tick: tick + event.step }));
      pending = [...pending, ...scheduled].sort((a, b) => a.tick - b.tick);
    },
    feed(tick, stepTime) {
      const due = pending.filter((event) => event.tick <= tick);
      pending = pending.slice(due.length);
      for (const { button, down } of due) {
        if (down) intents.hold(button, WRITER, stepTime);
        else intents.release(button, WRITER, stepTime);
      }
    },
  };
}
