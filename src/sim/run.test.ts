import { describe, expect, it } from 'vitest';
import { runEvents } from './events';
import { spawnPlayer, stepPlayer } from './player';
import { GATE_REACH } from './crown';
import { ARRIVING_STEPS, DYING_STEPS, stepRun } from './run';
import { GAMER_START, NEW_CLIMB, startRun, withStateAt, type NormalRun, type RunState } from './run-types';
import { PIT, script, simulateRun, TOWER } from './testkit';
import { sparkCount } from './sparks';
import { BASE_TILES, touchesReach } from './triggers';
import { DEFAULT_TUNING } from './tuning';
import { IDLE_FRAME } from './types';

const WALK_OFF = script({ steps: 60, move: 1 }, { steps: 600 });
const lantern = PIT.entities.lanterns[0]!;
const crumbler = PIT.entities.crumblers[0]!;
const seed = PIT.entities.seeds[0]!;
const spot = PIT.entities.potions[0]!;

function deathStep(trace: readonly RunState[]): number {
  const at = trace.findIndex((run) => run.player.mode.kind === 'dead');
  expect(at).toBeGreaterThan(0);
  return at;
}

/** A climb that lit the lantern, took the seed and the potion, and dropped the crumbler, back on the ledge. */
function midClimb(): NormalRun {
  const start = startRun(PIT, NEW_CLIMB);
  return {
    ...start,
    step: 500,
    checkpoint: lantern.index,
    lit: withStateAt(start.lit, lantern.index, true),
    taken: withStateAt(start.taken, seed.index, true),
    crumblers: withStateAt(start.crumblers, crumbler.index, { kind: 'gone', steps: 9 }),
    potionSpots: withStateAt(start.potionSpots, spot.index, { kind: 'taken' }),
    potion: { kind: 'lumen', stepsLeft: 900 },
    dash: { charges: 0, cooldown: 12 },
    powers: { dash: true, glide: false, sling: false },
    sparks: sparkCount(1),
  };
}

describe('stepRun, a fatal fall', () => {
  const trace = simulateRun(startRun(PIT, NEW_CLIMB), WALK_OFF, PIT);
  const died = deathStep(trace);

  it('fades out for 400 ms, respawns at the spawn, and fades in for 200 ms', () => {
    expect([DYING_STEPS, ARRIVING_STEPS]).toEqual([48, 24]);
    expect(trace[died - 1]!.phase).toEqual({ kind: 'playing' });
    expect(trace[died]!.phase).toEqual({ kind: 'dying', steps: 0 });
    expect(trace[died + 47]!.phase).toEqual({ kind: 'dying', steps: 47 });
    expect(trace[died + 48]!.phase).toEqual({ kind: 'arriving', steps: 0 });
    expect(trace[died + 48]!.player).toEqual(spawnPlayer(PIT));
    expect(trace[died + 71]!.phase).toEqual({ kind: 'arriving', steps: 23 });
    expect(trace[died + 72]!.phase).toEqual({ kind: 'playing' });
  });

  it('holds the dead player still under the fade and keeps counting steps', () => {
    expect(trace[died + 47]!.player).toBe(trace[died]!.player);
    expect(trace.map((run) => run.step)).toEqual(trace.map((_, i) => i + 1));
  });

  it('lets the player move while the screen fades in', () => {
    const moving = simulateRun(trace[died + 48]!, script({ steps: 10, move: 1 }), PIT);
    expect(moving.at(-1)!.phase.kind).toBe('arriving');
    expect(moving.at(-1)!.player.pos.x).toBeGreaterThan(PIT.spawn.x);
  });

  it('reports one death and one respawn', () => {
    const events = trace.flatMap((run, i) => runEvents(trace[i - 1] ?? startRun(PIT, NEW_CLIMB), run, PIT));
    expect(events.filter((event) => event.kind === 'died')).toEqual([{ kind: 'died', cause: 'fall' }]);
    expect(events.filter((event) => event.kind === 'respawned')).toHaveLength(1);
  });
});

describe('stepRun, a respawn', () => {
  it('stands the player on the checkpoint lantern and resets what a death does not keep', () => {
    const trace = simulateRun(midClimb(), WALK_OFF, PIT);
    const back = trace[deathStep(trace) + DYING_STEPS]!;
    expect(back.player).toMatchObject({ pos: lantern.base, vel: { x: 0, y: 0 }, mode: { kind: 'grounded' } });
    expect(back).toMatchObject({ checkpoint: lantern.index, lit: [true], taken: [true], powers: { dash: true, glide: false, sling: false }, sparks: 1 });
    expect(back).toMatchObject({ crumblers: [{ kind: 'standing' }], potionSpots: [{ kind: 'ready' }], potion: null });
    expect(back.dash).toEqual(startRun(PIT, NEW_CLIMB).dash);
    expect(back.step).toBe(500 + deathStep(trace) + DYING_STEPS + 1);
  });

  it('restarts a gamer run from nothing, with the step count at 0', () => {
    const start = { ...startRun(PIT, GAMER_START), powers: { dash: true, glide: false, sling: false }, finishedAt: 7 };
    const trace = simulateRun(start, WALK_OFF, PIT);
    const back = trace[deathStep(trace) + DYING_STEPS]!;
    expect(back).toEqual({ ...startRun(PIT, GAMER_START), phase: { kind: 'arriving', steps: 0 } });
    expect(back.step).toBe(0);
  });
});

describe('stepRun, the crown', () => {
  const CROWN = PIT.entities.shrines[0]!;
  const beside = { ...NEW_CLIMB, spawn: { x: 24, y: 1 } };
  const trace = simulateRun(startRun(PIT, beside), script({ steps: 120, move: 1 }, { steps: 60, move: -1 }), PIT);
  const first = trace.findIndex((run) => run.finishedAt !== null);

  it('finishes the biome on the first step the player touches the crown shrine', () => {
    expect(first).toBeGreaterThan(0);
    expect(trace[first]!.finishedAt).toBe(first + 1);
    expect(runEvents(trace[first - 1]!, trace[first]!, PIT)).toContainEqual({ kind: 'biomeFinished', steps: first + 1 });
  });

  it('finishes on the gate the shrine is drawn as, before the body reaches the tiles at its base', () => {
    const { player } = trace[first]!;
    expect(touchesReach(player, CROWN.base, GATE_REACH)).toBe(true);
    expect(touchesReach(trace[first - 1]!.player, CROWN.base, GATE_REACH)).toBe(false);
    expect(touchesReach(player, CROWN.base, BASE_TILES)).toBe(false);
  });

  it('keeps the first finish time while the run goes on', () => {
    expect(trace.at(-1)!.finishedAt).toBe(first + 1);
    expect(trace.at(-1)!.step).toBe(trace.length);
  });

  it('keeps the finish through a normal death', () => {
    const fallen = simulateRun({ ...midClimb(), finishedAt: 321 }, WALK_OFF, PIT);
    expect(fallen.at(-1)!.finishedAt).toBe(321);
  });
});

describe('stepRun, the solids', () => {
  const on = (x: number) => startRun(PIT, { ...NEW_CLIMB, spawn: { x, y: 4 } });
  const settle = (run: RunState) => simulateRun(run, script({ steps: 40 }), PIT).at(-1)!;

  it('stands on a crumbler while it shakes and falls through one that is gone', () => {
    const standing = on(15.5);
    const gone = { ...standing, crumblers: withStateAt(standing.crumblers, crumbler.index, { kind: 'gone' as const, steps: 0 }) };
    expect(settle(standing).player.pos.y).toBe(4);
    expect(settle(gone).player.pos.y).toBe(1);
  });

  it('falls through a hidden platform and stands on it under Lumen', () => {
    const dark = on(19.5);
    const lumen = { ...dark, potion: { kind: 'lumen' as const, stepsLeft: 1200 } };
    expect(settle(dark).player.pos.y).toBe(1);
    expect(settle(lumen).player.pos.y).toBe(4);
  });
});

describe('stepRun in a world without entities', () => {
  it('moves the player exactly as stepPlayer does', () => {
    const frames = script({ steps: 40, move: 1 }, { steps: 30, move: 1, jump: true }, { steps: 200, move: -1 }, { steps: 20, jump: true });
    let player = spawnPlayer(TOWER);
    let run: RunState = startRun(TOWER, NEW_CLIMB);
    for (const frame of [...frames, IDLE_FRAME]) {
      player = stepPlayer(player, frame, TOWER, DEFAULT_TUNING);
      run = stepRun(run, frame, TOWER, DEFAULT_TUNING);
      expect(run.player).toEqual(player);
    }
    expect(player.pos).not.toEqual(TOWER.spawn);
  });
});
