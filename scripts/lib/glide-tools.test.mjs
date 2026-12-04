import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseReplay } from '../../src/debug/replay-json.ts';
import { worldNamed } from '../../src/game/worlds.ts';
import { loadWorld } from '../../src/level/worlds.ts';
import { isGliding } from '../../src/sim/glide.ts';
import { startAtLantern } from '../../src/sim/lanterns.ts';
import { PLAYER_BODY } from '../../src/sim/player.ts';
import { NEW_CLIMB, startRun } from '../../src/sim/run-types.ts';
import { stepRun } from '../../src/sim/run.ts';
import { activeWorldCopy } from '../../src/sim/solids.ts';
import { DEFAULT_TUNING } from '../../src/sim/tuning.ts';
import { STEP_HZ } from '../../src/sim/types.ts';
import { worldOf } from '../../src/sim/world.ts';
import { createFairness } from './fairness.mjs';
import { createSearch, frame } from './route-search.mjs';

const tuning = DEFAULT_TUNING;
const REPLAYS = new URL('../replays/', import.meta.url);
const bar = Math.round((50 * STEP_HZ) / 1000);
const GLIDE = { dash: false, glide: true };
const NONE = { dash: false, glide: false };
const span = (n, move, held = false) => Array.from({ length: n }, () => frame(move, held, false));
const glides = (start, frames, world) => {
  let run = start;
  return frames.some((f) => {
    const gliding = isGliding(run, f);
    run = stepRun(run, f, world, tuning);
    return gliding;
  });
};

describe('route search with the glide', { timeout: 120_000 }, () => {
  const world = loadWorld('proving-glide');
  const { solve } = createSearch({ world, tuning, stepRun });
  const FAR = { x: [14, 17], y: 3 };

  it('finds the hop over the open pit as a jump held into a glide, and finds none for a run without the power', () => {
    const start = startRun(world, { ...NEW_CLIMB, powers: GLIDE });
    const [hit] = solve(start, FAR, { depth: 2 });
    expect(hit?.run.player.pos.y).toBe(3);
    expect(glides(start, hit.frames, world)).toBe(true);
    const shrineless = { ...world, entities: { ...world.entities, shrines: [] } };
    expect(createSearch({ world: shrineless, tuning, stepRun }).solve(startRun(shrineless, NEW_CLIMB), FAR, { depth: 2 })).toEqual([]);
  });

  it("finds the Wisp tunnel's crossing: a glide, the air jump, and a second glide", () => {
    const start = startRun(world, startAtLantern(world, 'proving-glide:1'));
    const [hit] = solve(start, { x: [15, 17], y: 18 }, { depth: 3 });
    expect(hit?.run.player.pos.y).toBe(18);
    expect(hit.frames.filter((f) => f.jumpPressed).length).toBeGreaterThanOrEqual(2);
    expect(glides(start, hit.frames, world)).toBe(true);
  });
});

/** A ledge at height `from` on the left and one at height 3 on the right, `gap` tiles apart, over thorns. */
function drop(from, gap) {
  const rows = [];
  for (let y = from + 8; y >= 0; y--) {
    const row = ['#', ...'.'.repeat(22), '#'];
    if (y === 0) row.fill('#');
    if (y === 1) row.fill('^', 1, 23);
    if (y === from - 1) row.fill('#', 1, 5);
    if (y === from) row[2] = 'S';
    if (y === 2) row.fill('#', 5 + gap, 23);
    rows.push(row.join(''));
  }
  return worldOf({ id: 'drop', width: 24, rows });
}

describe('fairness with the glide', { timeout: 120_000 }, () => {
  const world = drop(3, 8);
  const lever = createFairness({ world, tuning, stepRun, activeWorldCopy, PLAYER_BODY, STEP_HZ, bar });
  const RISE = 27;
  /** A run-up, a jump held `hold` steps, and the stick held right to the far ledge. */
  const hop = (hold) => [...span(20, 1), frame(1, true, true), ...span(hold - 1, 1, true), ...span(300 - hold, 1), ...span(STEP_HZ, 0)];
  const start = (powers) => startRun(world, { ...NEW_CLIMB, powers });
  const lands = (frames) => {
    let run = start(GLIDE);
    for (const f of frames) run = stepRun(run, f, world, tuning);
    return run.player.mode.kind === 'grounded' && run.player.pos.x > 13;
  };
  const shortest = Array.from({ length: 200 }, (_, n) => n + RISE).find((hold) => lands(hop(hold)));

  it('measures a glide at the hold it was let go at, to the step, where a jump without the glide stops at the rise', () => {
    expect(shortest).toBeGreaterThan(2 * RISE);
    const [row] = lever.measure(start(GLIDE), hop(shortest + 3)).rows;
    expect(row.p).toMatchObject({ kind: 'jump', hold: shortest + 3 });
    expect(row).toMatchObject({ holdShort: 3, joint: bar, below: false });
    const [plain] = lever.measure(start(NONE), hop(shortest + 3)).rows;
    expect(plain.p.hold).toBe(RISE);
  });

  it('says any longer hold lands for a glide that lands before its hold ends, as a hold far past the landing does', () => {
    const [row] = lever.measure(start(GLIDE), hop(shortest + 3)).rows;
    expect(row.p.hold + row.holdLong).toBeGreaterThan(row.p.end - row.p.i);
    expect(row.full).toBe(true);
    expect(lands(hop(shortest + 3 + 100))).toBe(true);
  });

  it('passes a glide let go on the last step that lands, since an aim 50 ms later lands at every release within the bar', () => {
    const rows = lever.measure(start(GLIDE), hop(shortest)).rows;
    expect(rows[0]).toMatchObject({ holdShort: 0, joint: bar });
  });
});

describe('a replay that cannot glide', () => {
  const names = readdirSync(REPLAYS).filter((file) => file.startsWith('biome-1-') && file.endsWith('.json'));
  const biome1 = names.map((file) => ({ file, ...parseReplay(readFileSync(new URL(file, REPLAYS), 'utf8'), worldNamed) }));
  const canGlide = ({ replay, world }) => (replay.start.powers?.glide ?? false) || world.entry.glide || world.entities.shrines.some((s) => s.kind === 'power' && s.power === 'glide');

  it('is every committed Biome 1 replay: none starts with the glide and Biome 1 has no glide shrine, so no state the lever or the search steps holds it and neither takes a glide branch', () => {
    expect(biome1.length).toBeGreaterThanOrEqual(13);
    expect(biome1.filter(canGlide).map(({ file }) => file)).toEqual([]);
  });
});
