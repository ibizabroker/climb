import type { InputFrame } from '../sim/types';

export const BUTTONS = ['left', 'right', 'jump', 'dash'] as const;
export type Button = (typeof BUTTONS)[number];
/**
 * A pause, a resume or a restart keeps these held while their key is still down, so a jump flies the same arc and a
 * direction walks on. Each writer that cannot keep its own lets go of it, as the touch stick does.
 */
export const KEPT_THROUGH_MENUS: readonly Button[] = ['left', 'right', 'jump'];
/** New Climb and Continue keep only directions, since a new run's first step has no step before it to show jump held. */
export const KEPT_INTO_A_NEW_RUN: readonly Button[] = ['left', 'right'];

/**
 * Writers queue timed events and the simulation reads one frame per step.
 * Every `at` and `stepTime` is in milliseconds on one shared clock, the one
 * behind `performance.now()` and `Event.timeStamp`.
 */
export interface Intents {
  /** `id` names the writer, such as a key code or a pointer, so writers never clear each other. */
  hold: (button: Button, id: string, at: number) => void;
  release: (button: Button, id: string, at: number) => void;
  /** Drops every hold except those of the `keep` buttons, which stay down until their own writer releases them. */
  releaseAll: (at: number, keep?: readonly Button[]) => void;
  /**
   * Applies the events at or before `stepTime`, then reads the frame. One writer's
   * events apply in order of arrival, so an event waits behind an earlier one from
   * its own writer and never behind another writer's. Call exactly once per simulation step.
   */
  sampleFrame: (stepTime: number) => InputFrame;
  /**
   * Applies the events at or before `at` and drops every jump or dash press made since the last step, as on the way
   * back to play from a menu, so the key that confirms Resume or a dash tapped in the menu never reaches the simulation.
   * A jump or dash the last step did not show held lets go too, since only a press can show it held. Not a step.
   */
  drain: (at: number) => void;
}

interface Hold {
  readonly button: Button;
  readonly id: string;
}

type InputEvent =
  | ({ readonly kind: 'hold' | 'release'; readonly at: number } & Hold)
  | { readonly kind: 'releaseAll'; readonly at: number; readonly keep: readonly Button[] };

function newestDirection(oldestFirst: readonly Hold[]): InputFrame['move'] {
  let move: InputFrame['move'] = 0;
  for (const { button } of oldestFirst) {
    if (button === 'left') move = -1;
    else if (button === 'right') move = 1;
  }
  return move;
}

export function createIntents(): Intents {
  let inArrivalOrder: InputEvent[] = [];
  let oldestFirst: readonly Hold[] = [];
  /** A press stays latched until the next sample reads it, so a tap between two samples is never lost. */
  const latched = { jump: false, dash: false };
  const shownHeld = { jump: false, dash: false };
  /** Whether every key on the button was up at some instant since the last step. */
  const wentUp = { jump: true, dash: true };
  const isDown = (button: Button): boolean => oldestFirst.some((h) => h.button === button);

  function apply(event: InputEvent): void {
    if (event.kind === 'releaseAll') {
      oldestFirst = oldestFirst.filter((h) => event.keep.includes(h.button));
      return;
    }
    const { button, id } = event;
    const isHeld = oldestFirst.some((h) => h.button === button && h.id === id);
    if (event.kind === 'release') {
      oldestFirst = oldestFirst.filter((h) => h.button !== button || h.id !== id);
    } else if (!isHeld) {
      if (button === 'jump' || button === 'dash') latched[button] = true;
      oldestFirst = [...oldestFirst, { button, id }];
    }
  }

  function applyDue(stepTime: number): void {
    if (inArrivalOrder.length === 0) return;
    const waiting: InputEvent[] = [];
    const waitingWriters = new Set<string>();
    let releaseAllWaits = false;
    for (const event of inArrivalOrder) {
      const behindEarlier =
        releaseAllWaits ||
        (event.kind === 'releaseAll' ? waiting.length > 0 : waitingWriters.has(event.id));
      if (!behindEarlier && event.at <= stepTime) {
        apply(event);
        for (const button of ['jump', 'dash'] as const) if (!isDown(button)) wentUp[button] = true;
        continue;
      }
      waiting.push(event);
      if (event.kind === 'releaseAll') releaseAllWaits = true;
      else waitingWriters.add(event.id);
    }
    inArrivalOrder = waiting;
  }

  function readAction(button: 'jump' | 'dash'): { held: boolean; pressed: boolean } {
    const down = isDown(button);
    const cameUp = wentUp[button];
    wentUp[button] = !down;
    // A key that came up and went down again between two steps that both show the button held, as when a lost keyup
    // heals, shows it up for one step before its press. A second key on a button still held presses at once, as it can.
    if (latched[button] && shownHeld[button] && cameUp) {
      shownHeld[button] = false;
      return { held: false, pressed: false };
    }
    const pressed = latched[button];
    latched[button] = false;
    const tappedAndReleasedSinceLastSample = pressed && !down;
    shownHeld[button] = down || tappedAndReleasedSinceLastSample;
    return { held: shownHeld[button], pressed };
  }

  return {
    hold: (button, id, at) => void inArrivalOrder.push({ kind: 'hold', at, button, id }),
    release: (button, id, at) => void inArrivalOrder.push({ kind: 'release', at, button, id }),
    releaseAll: (at, keep = []) => void inArrivalOrder.push({ kind: 'releaseAll', at, keep }),
    drain(at) {
      applyDue(at);
      for (const button of ['jump', 'dash'] as const) {
        latched[button] = false;
        if (!shownHeld[button]) oldestFirst = oldestFirst.filter((h) => h.button !== button);
      }
    },
    sampleFrame(stepTime) {
      applyDue(stepTime);

      const jump = readAction('jump');
      const dash = readAction('dash');
      return {
        move: newestDirection(oldestFirst),
        jumpHeld: jump.held,
        jumpPressed: jump.pressed,
        dashHeld: dash.held,
        dashPressed: dash.pressed,
      };
    },
  };
}
