import { describe, expect, it } from 'vitest';
import { overlapsSolid } from './collide';
import { GONE_STEPS, SHAKE_STEPS } from './crumble';
import { runEvents } from './events';
import { PLAYER_BODY } from './player';
import { DYING_STEPS } from './run';
import { NEW_CLIMB, startRun, withStateAt, type CrumblerState, type RunState } from './run-types';
import { activeWorld } from './solids';
import { PIT, script, simulateRun } from './testkit';
import type { Player } from './types';

const crumbler = PIT.entities.crumblers[0]!;
const { rect } = crumbler;
const stateOf = (run: RunState) => run.crumblers[crumbler.index]!;
const kinds = (trace: readonly RunState[]) => trace.map((run) => stateOf(run).kind);
const firstAt = (trace: readonly RunState[], kind: CrumblerState['kind']) => kinds(trace).indexOf(kind);

/** The player at rest on the crumbler's top, or beside its right face. */
const onTop = () => startRun(PIT, { ...NEW_CLIMB, spawn: { x: 15.5, y: rect.top } });
const beside = () => startRun(PIT, { ...NEW_CLIMB, spawn: { x: rect.right + PLAYER_BODY.halfWidth, y: rect.bottom + 0.9 } });
const withCrumbler = (run: RunState, state: CrumblerState): RunState => ({
  ...run,
  crumblers: withStateAt(run.crumblers, crumbler.index, state),
});
const away = (state: CrumblerState) => withCrumbler(startRun(PIT, { ...NEW_CLIMB, spawn: { x: 3, y: 1 } }), state);

describe('crumbler timing', () => {
  const trace = simulateRun(onTop(), script({ steps: 200 }), PIT);

  it('starts shaking on the step the player stands on it', () => {
    expect(firstAt(trace, 'shaking')).toBe(0);
    expect(stateOf(trace[0]!)).toEqual({ kind: 'shaking', steps: 0 });
  });

  it('falls 0.45 seconds, 54 steps, after it started shaking', () => {
    expect(SHAKE_STEPS).toBe(54);
    expect(kinds(trace).slice(0, 54).every((kind) => kind === 'shaking')).toBe(true);
    expect(stateOf(trace[53]!)).toEqual({ kind: 'shaking', steps: 53 });
    expect(stateOf(trace[54]!)).toEqual({ kind: 'gone', steps: 0 });
  });

  it('drops the player through once it is gone, onto the floor', () => {
    expect(trace[53]!.player.pos.y).toBe(rect.top);
    expect(trace.at(-1)!.player.pos.y).toBe(1);
  });

  it('reports the start, the fall, and the landing once each', () => {
    const events = trace.flatMap((run, i) => runEvents(i === 0 ? onTop() : trace[i - 1]!, run, PIT));
    expect(events.filter((e) => e.kind === 'crumbleStarted')).toEqual([{ kind: 'crumbleStarted', crumbler: crumbler.index }]);
    expect(events.filter((e) => e.kind === 'crumbled')).toEqual([{ kind: 'crumbled', crumbler: crumbler.index }]);
  });

  it('keeps shaking to its end even after the player jumps off', () => {
    const hop = simulateRun(onTop(), script({ steps: 5 }, { steps: 20, jump: true, move: -1 }, { steps: 100, move: -1 }), PIT);
    expect(stateOf(hop.at(-1)!).kind).toBe('gone');
  });
});

describe('crumbler ground dash', () => {
  const ledge = { ...PIT, solids: [...PIT.solids, { left: 9, bottom: 3, right: 14, top: 4 }] };
  const dashing = { ...startRun(ledge, { ...NEW_CLIMB, powers: { dash: true, glide: false, sling: false }, spawn: { x: 10, y: 4 } }) };

  it('starts shaking when the player dashes across its top', () => {
    const trace = simulateRun(dashing, script({ steps: 5 }, { steps: 30, move: 1, dash: true }), ledge);
    const at = firstAt(trace, 'shaking');
    expect(at).toBeGreaterThanOrEqual(0);
    expect(trace[at]!.player.mode.kind).toBe('dash');
  });
});

describe('crumbler wall slide', () => {
  it('starts shaking when the player slides down its side', () => {
    const trace = simulateRun(beside(), script({ steps: 40, move: -1 }), PIT);
    const at = firstAt(trace, 'shaking');
    expect(at).toBeGreaterThanOrEqual(0);
    expect(trace[at]!.player.mode.kind).toBe('wallSlide');
  });

  it('does not start when the player falls past without pressing into it', () => {
    const trace = simulateRun(beside(), script({ steps: 40 }), PIT);
    expect(kinds(trace).every((kind) => kind === 'standing')).toBe(true);
  });
});

describe('crumbler return', () => {
  it('stands again 3 seconds, 360 steps, after it fell', () => {
    expect(GONE_STEPS).toBe(360);
    const trace = simulateRun(away({ kind: 'gone', steps: 0 }), script({ steps: 400 }), PIT);
    expect(stateOf(trace[358]!)).toEqual({ kind: 'gone', steps: 359 });
    expect(stateOf(trace[359]!)).toEqual({ kind: 'standing' });
    expect(runEvents(trace[358]!, trace[359]!, PIT)).toEqual([{ kind: 'restored', crumbler: crumbler.index }]);
  });

  it('stays gone while the player overlaps it, and returns on the first step the player is clear', () => {
    const inside: Player = { ...onTop().player, pos: { x: 15.5, y: 3.9 }, mode: { kind: 'airborne', origin: { via: 'drop' }, steps: 0, bufferedJump: null, fallFrom: 3.9 } };
    const start = withCrumbler({ ...onTop(), player: inside }, { kind: 'gone', steps: GONE_STEPS - 3 });
    const trace = simulateRun(start, script({ steps: 80 }), PIT);
    const overlapping = trace.map((run) => overlapsSolid(run.player.pos, PLAYER_BODY, [rect]));
    const clear = overlapping.indexOf(false);
    expect(clear).toBeGreaterThan(3);
    expect(kinds(trace).slice(0, clear)).toEqual(Array(clear).fill('gone'));
    expect(stateOf(trace[clear]!).kind).toBe('standing');
  });

  it('can be stood on again after it returns', () => {
    const trace = simulateRun(away({ kind: 'gone', steps: 0 }), script({ steps: 400 }), PIT);
    const back = trace.at(-1)!;
    const again = simulateRun({ ...onTop(), crumblers: back.crumblers }, script({ steps: 20 }), PIT);
    expect(again.at(-1)!.player.pos.y).toBe(rect.top);
  });
});

describe('crumbler reset', () => {
  it('stands every crumbler again when the player respawns', () => {
    const dead: Player = { ...onTop().player, mode: { kind: 'dead', cause: 'fall' } };
    const start = withCrumbler({ ...onTop(), player: dead }, { kind: 'shaking', steps: 20 });
    const trace = simulateRun(start, script({ steps: DYING_STEPS + 1 }), PIT);
    expect(stateOf(trace[DYING_STEPS - 1]!)).toEqual({ kind: 'shaking', steps: 20 });
    expect(stateOf(trace[DYING_STEPS]!)).toEqual({ kind: 'standing' });
  });
});

describe('landing on a crumbler', () => {
  it('reports a jump buffered just before touchdown as a landing, then a jump', () => {
    const start = startRun(PIT, { ...NEW_CLIMB, spawn: { x: 15.5, y: rect.top + 0.3 } });
    const trace = simulateRun(start, script({ steps: 3 }, { steps: 3, jump: true }, { steps: 20 }), PIT);
    const events = trace.flatMap((run, i) => runEvents(i === 0 ? start : trace[i - 1]!, run, PIT)).map((e) => e.kind);
    expect(events).toContain('jumped');
    expect(events).toContain('landed');
  });
});

describe('leaving a crumbler by jumping', () => {
  it('starts the shake for a jump buffered just before touchdown, which goes air to air', () => {
    const start = startRun(PIT, { ...NEW_CLIMB, spawn: { x: 15.5, y: rect.top + 0.3 } });
    const trace = simulateRun(start, script({ steps: 3 }, { steps: 3, jump: true }, { steps: 20 }), PIT);
    const launched = trace.findIndex((run) => run.player.mode.kind === 'airborne' && run.player.mode.steps === 0 && run.player.mode.origin.via === 'jump');
    expect(launched).toBeGreaterThanOrEqual(0);
    expect(stateOf(trace[launched]!)).toEqual({ kind: 'shaking', steps: 0 });
  });

  it('cannot be bounced on forever: pressing jump at any cadence drops it', () => {
    for (let gap = 0; gap < 40; gap++) {
      const presses = Array.from({ length: 200 }, () => [{ steps: 1, jump: true }, { steps: gap }]).flat().filter((frame) => frame.steps > 0);
      const trace = simulateRun(onTop(), script(...presses), PIT);
      expect(kinds(trace), `gap ${gap}`).toContain('gone');
    }
  });

  it('starts the shake for a wall jump pressed as the player meets its face', () => {
    const trace = simulateRun(beside(), script({ steps: 30, move: -1, jump: true }), PIT);
    const jumped = trace.findIndex((run) => run.player.mode.kind === 'airborne' && run.player.mode.origin.via === 'wallJump');
    expect(jumped).toBeGreaterThanOrEqual(0);
    expect(stateOf(trace[jumped]!)).toEqual({ kind: 'shaking', steps: 0 });
  });
});

describe('the shared active solids', () => {
  it('survive a runEvents call made while the step still holds them', () => {
    const held = activeWorld(onTop(), PIT);
    const before = [...held.solids];
    const fallen = withCrumbler(onTop(), { kind: 'gone', steps: 0 });
    runEvents(fallen, { ...fallen, player: { ...fallen.player, pos: { x: 15.5, y: 1 } } }, PIT);
    expect(held.solids).toEqual(before);
    expect(held.solids).toContain(rect);
  });
});

