// Finds the inputs that carry a run from waypoint to waypoint in a biome, and writes them as a replay.
// usage: node scripts/level-route.mjs <route.json> [--out replay.json] [--gamer gamer.json] [--fair]
// A route is { world, start: <lantern id, or null for the spawn of a new climb>, hops, end }, and `world` defaults to
// biome-1. A hop is a ledge to stand on, { x: [x0, x1], y }, a seed count to reach, { seeds, at: [x, y] }, fixed
// input, { tokens: 'RP12 R30' }, or a section's replay in the route's world, { replay: <name in scripts/replays> }. `end` idles that many
// steps. --gamer also writes the same inputs as a gamer run, checked the same way. A ledge or seed hop searches plain
// moves first and dashes only when they find no route, or from the start when its `opts` say `dash: true`; `opts`
// also take the beam's `depth` and `beam`. A ledge or seed hop with `gone: [x, y]` also needs the cracked rock at that
// tile broken, or sure to break where the shadow walks next.
// A route with `potions: false` never searches a path that picks up a potion. --fair holds each search and tokens hop
// to both bars of scripts/lib/fairness.mjs, the window and the rhythm: a search hop takes the first of the shortest few
// routes its search finds that meets both (plain moves, then dashes), and the tool exits 1, writing nothing, at the
// first hop with no such route or whose tokens miss a bar. A replay hop is not measured again: measure its replay with
// npm run level:fairness.
// Coordinates are the whole biome's. The search runs in the whole biome, and the written replay is parsed and played
// again; the tool exits 1 and writes nothing unless that run ends where the search did, with the same lanterns and seeds.
// It exits 1 at the first hop that makes a press keys cannot make, such as a jump pressed while still held.
import { readFileSync, writeFileSync } from 'node:fs';
import { runnerImport } from 'vite';
import { createFairness, SURVIVE } from './lib/fairness.mjs';
import { createSearch, dead, frame, kind, nearWorlds } from './lib/route-search.mjs';

const root = new URL('..', import.meta.url).pathname;
const load = async (path) => (await runnerImport(`${root}${path}`, { root, logLevel: 'error' })).module;
const { unpressableStep } = await load('src/debug/replay-frames.ts');
const [{ loadWorld, worldIdOf }, { stepRun }, { startRun, NEW_CLIMB, GAMER_START }, { startAtLantern }, { DEFAULT_TUNING }, { parseReplay, stringifyReplay }, { playReplay }, { worldNamed }, { activeWorldCopy }, { shadowStirs }, { PLAYER_BODY }, { STEP_HZ }] =
  await Promise.all([
    load('src/level/worlds.ts'),
    load('src/sim/run.ts'),
    load('src/sim/run-types.ts'),
    load('src/sim/lanterns.ts'),
    load('src/sim/tuning.ts'),
    load('src/debug/replay-json.ts'),
    load('src/sim/replay.ts'),
    load('src/game/worlds.ts'),
    load('src/sim/solids.ts'),
    load('src/sim/shadow.ts'),
    load('src/sim/player.ts'),
    load('src/sim/types.ts'),
  ]);

const routePath = process.argv[2];
const route = JSON.parse(readFileSync(routePath, 'utf8'));
const WORLD = route.world ?? 'biome-1';
if (!worldIdOf(WORLD)) throw new Error(`${routePath}: no world ${WORLD}`);
const world = loadWorld(WORLD);
const tuning = DEFAULT_TUNING;
const DIRS = { L: -1, N: 0, R: 1 };
const { play, solve } = createSearch({ world, tuning, stepRun, shadowStirs });
const fair = process.argv.includes('--fair');
const worldNear = nearWorlds(world, tuning);
const { measure, rhythm, BAR } = createFairness({ world, tuning, stepRun: (run, input) => stepRun(run, input, worldNear(run), tuning), activeWorldCopy: (run) => activeWorldCopy(run, worldNear(run)), shadowStirs, PLAYER_BODY, STEP_HZ, bar: Math.round((50 * STEP_HZ) / 1000) });
const idleFrames = (n) => Array.from({ length: n }, () => frame(0, false, false));

const ms = (steps) => Math.round((steps * 1000) / STEP_HZ);

/**
 * Where the hop's `frames`, played on from the hop before, first miss a bar of scripts/lib/fairness.mjs, or null when
 * they meet both. `before` is the run and inputs of the hop before, so a press early in this hop is measured against
 * what came before it.
 */
function unfairness(before, frames) {
  const all = before.frames.concat(frames, idleFrames(STEP_HZ));
  const opts = { after: before.frames.length, stopAtBelow: true };
  const row = measure(before.run, all, opts).rows.find((r) => r.below);
  if (row) return `a ${row.p.kind} at (${row.x.toFixed(1)}, ${row.y.toFixed(1)}) with ${row.joint < 0 ? 'no window' : `a ±${ms(row.joint)} ms window`}, under the ±${ms(BAR)} ms bar`;
  const flight = rhythm(before.run, all, opts).find((f) => f.below);
  if (flight) return `the wall-jump flight from (${flight.x.toFixed(1)}, ${flight.y.toFixed(1)}), where more than ${Math.round((1 - SURVIVE) * flight.trials)} of ${flight.trials} rhythm trials miss`;
  return null;
}

/** The route a search hop takes: the shortest, or with --fair the first of the shortest few that meets both bars, plain moves before dashes. */
function searchHop(run, hop, before) {
  const base = { ...(route.potions === false ? { potions: false } : {}), prev: before.frames.at(-1), ...hop.opts };
  const tries = base.dash || !run.powers.dash ? [base] : [base, { ...base, dash: true }];
  if (!fair) {
    for (const opts of tries) {
      const [best] = solve(run, hop, opts);
      if (best) return best;
    }
    return null;
  }
  for (const opts of tries) {
    for (const [n, hit] of solve(run, hop, { keep: 12, ...opts }).entries()) {
      const miss = unfairness(before, hit.frames);
      if (!miss) return hit;
      console.log(`  FAIR: ${opts.dash ? 'dash' : 'plain'} route ${n + 1} misses at ${miss}`);
    }
  }
  return null;
}

/** Tokens: <L|N|R>[P|J][D]<steps>. P presses jump on the first step and holds it, J holds it, D presses dash on the first step. */
function framesOf(tokens) {
  const out = [];
  for (const token of tokens.trim().split(/\s+/).filter(Boolean)) {
    const m = /^([LNR])(P|J)?(D)?(\d+)$/.exec(token);
    if (!m) throw new Error(`bad token ${token}`);
    const [, dir, jump, dash, n] = m;
    for (let i = 0; i < Number(n); i++) out.push(frame(DIRS[dir], Boolean(jump), jump === 'P' && i === 0, Boolean(dash) && i === 0));
  }
  return out;
}

const idle = (f) => !f.move && !f.jumpHeld && !f.dashHeld;

/** Walks each [dir, steps] in `moves`, then idles until the feet stop: null if the feet leave the ground. */
function settle(run, moves) {
  let r = run;
  const frames = [];
  for (const [dir, steps] of moves) for (let i = 0; i < steps; i++) frames.push(frame(dir, false, false));
  for (const f of frames) {
    r = stepRun(r, f, world, tuning);
    if (kind(r) !== 'grounded') return null;
  }
  for (let i = 0; i < 240 && r.player.vel.x !== 0; i++) {
    r = stepRun(r, frame(0, false, false), world, tuning);
    frames.push(frame(0, false, false));
    if (kind(r) !== 'grounded') return null;
  }
  return r.player.vel.x === 0 ? { run: r, frames } : null;
}

/** Small hops that land back on the ledge underfoot and stop: a hold of the jump and a short push in the air. A walk moves the feet only in steps of a fifteenth of a tile; a hop lands between them. */
function hops(run) {
  const leads = [{ run, frames: [] }];
  for (const hold of [1, 4]) for (const dir of [-1, 1]) for (let push = 1; push <= 16; push++) {
    let r = run;
    const frames = [];
    for (let i = 0; i < 240 && (i < 3 || kind(r) !== 'grounded'); i++) {
      const f = frame(i < push ? dir : 0, i < hold, i === 0);
      r = stepRun(r, f, world, tuning);
      frames.push(f);
      if (dead(r)) break;
    }
    if (kind(r) !== 'grounded' || r.player.pos.y !== run.player.pos.y) continue;
    const got = settle(r, []);
    if (got) leads.push({ run: got.run, frames: frames.concat(got.frames) });
  }
  return leads;
}

/**
 * Ways to stand still near `x` on the ledge underfoot, nearest first, then facing as a fresh run does: stop, maybe
 * walk near `x`, hop, then walk. A walk from rest moves the feet by a fixed set of distances, so the hop shifts them.
 */
function* approaches(moving, x) {
  const stopped = settle(moving, []);
  if (!stopped) return;
  const run = stopped.run;
  const walks = [];
  for (const dir of [-1, 1]) for (let n = 0; n <= 160; n++) {
    const got = settle(run, [[dir, n]]);
    if (got) walks.push({ moves: [[dir, n]], dx: got.run.player.pos.x - run.player.pos.x });
  }
  const nearest = (from) => walks.map((w) => ({ w, off: Math.abs(from + w.dx - x) })).sort((p, q) => p.off - q.off);
  const walked = settle(run, nearest(run.player.pos.x)[0].w.moves);
  const leads = [...hops(run), ...(walked ? hops(walked.run).map((lead) => ({ run: lead.run, frames: walked.frames.concat(lead.frames) })) : [])];
  const tried = [];
  for (const lead of leads) {
    for (const { w } of nearest(lead.run.player.pos.x).slice(0, 4)) {
      const got = settle(lead.run, w.moves);
      if (got) tried.push({ run: got.run, frames: stopped.frames.concat(lead.frames, got.frames), off: Math.abs(got.run.player.pos.x - x), facing: got.run.facing === 1 ? 0 : 1 });
    }
  }
  tried.sort((a, b) => a.off - b.off || a.facing - b.facing || a.frames.length - b.frames.length);
  yield* tried.slice(0, 60);
}

/**
 * Plays a section's replay, recorded from its entry lantern, from where the run stands: it stops on the replay's
 * entry ledge as near the lantern as a walk gets, then plays the replay's inputs up to its closing idle. A hop passes
 * when the run ends grounded at the height the replay ends, with no death.
 */
function replayHop(run, name) {
  const { replay } = parseReplay(readFileSync(`${root}scripts/replays/${name}.json`, 'utf8'), worldNamed);
  if (replay.world !== WORLD) throw new Error(`${name} plays in ${replay.world}, and this route plays in ${WORLD}`);
  const own = playReplay(replay, world);
  let end = replay.frames.findLastIndex((f) => !idle(f)) + 1;
  while (end < own.length && !(kind(own[end - 1]) === 'grounded' && own[end - 1].player.vel.x === 0)) end++;
  const frames = replay.frames.slice(0, end);
  const goal = own[end - 1].player.pos;
  const x = startRun(world, replay.start).player.pos.x;
  for (const lead of approaches(run, x)) {
    const got = play(lead.run, frames, false);
    if (!got.dead && kind(got.run) === 'grounded' && got.run.player.pos.y === goal.y) {
      console.log(`  stood ${lead.off.toFixed(4)} from the lantern`);
      return { run: got.run, frames: lead.frames.concat(got.frames) };
    }
  }
  return null;
}

const fmt = (run) => `(${run.player.pos.x.toFixed(2)}, ${run.player.pos.y.toFixed(2)}) ${kind(run)} step ${run.step}`;

const start = route.start === null ? NEW_CLIMB : startAtLantern(world, route.start);
if (!start) throw new Error(`no lantern ${route.start}`);
let run = startRun(world, start);
const all = [];
let before = { run, frames: [] };
console.log(`start ${route.start} ${fmt(run)}`);
for (const [i, hop] of route.hops.entries()) {
  let got;
  if (hop.tokens) {
    got = play(run, framesOf(hop.tokens), false);
    if (got.dead) throw new Error(`hop ${i} tokens die at ${fmt(got.run)}`);
    const miss = fair && unfairness(before, got.frames);
    if (miss) {
      console.log(`hop ${i} tokens: NOT FAIR, they miss at ${miss}`);
      process.exit(1);
    }
  } else if (hop.replay) {
    got = replayHop(run, hop.replay);
    if (!got) {
      console.log(`hop ${i} -> ${hop.replay}: NO START near its lantern from ${fmt(run)} plays it through`);
      process.exit(1);
    }
    console.log(`hop ${i} -> ${hop.replay}: ${got.frames.length} steps`);
  } else {
    const t0 = Date.now();
    got = searchHop(run, hop, before);
    if (!got) {
      console.log(`hop ${i} -> ${JSON.stringify(hop)}: NO ${fair ? 'FAIR ' : ''}ROUTE from ${fmt(run)}`);
      process.exit(1);
    }
    console.log(`hop ${i} -> ${JSON.stringify(hop)}: ${got.frames.length} steps, ${Date.now() - t0} ms`);
  }
  all.push(...got.frames);
  const unpressable = unpressableStep(all);
  if (unpressable !== null) {
    console.log(`hop ${i}: step ${unpressable} is a press the keys cannot make, so no player can play this replay`);
    process.exit(1);
  }
  before = { run, frames: got.frames };
  run = got.run;
  console.log(`  at ${fmt(run)} seeds ${run.taken.filter(Boolean).length}`);
}
for (let i = 0; i < (route.end ?? 60); i++) {
  const f = frame(0, false, false);
  run = stepRun(run, f, world, tuning);
  all.push(f);
  if (dead(run)) throw new Error(`the end idle dies at ${fmt(run)}`);
}
console.log(`end ${fmt(run)} ${(all.length / 120).toFixed(1)} s, seeds ${run.taken.filter(Boolean).length}`);

/** Returns the replay text only if it plays back to where the search ended, with no death. */
function validated(runStart) {
  const text = `${stringifyReplay({ world: WORLD, tuning, start: runStart, frames: all }, world)}\n`;
  const parsed = parseReplay(text, worldNamed);
  const trace = playReplay(parsed.replay, parsed.world);
  const ending = (r, deaths) => ({ x: r.player.pos.x, y: r.player.pos.y, deaths, finishedAt: r.finishedAt, taken: r.taken.join() });
  const deaths = trace.filter((r, i) => kind(r) === 'dead' && (i === 0 || kind(trace[i - 1]) !== 'dead')).length;
  const searched = ending(run, 0);
  const replayed = ending(trace.at(-1), deaths);
  const differs = Object.keys(searched).filter((key) => searched[key] !== replayed[key]);
  if (runStart.mode === 'normal' && run.lit.join() !== trace.at(-1).lit.join()) differs.push('lit');
  if (differs.length) {
    for (const key of differs) console.log(`${runStart.mode}: replay ${key} is ${replayed[key]}, the search ended at ${searched[key]}`);
    process.exit(1);
  }
  console.log(`the ${runStart.mode} replay ends where the search did`);
  return text;
}

const flag = (name) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : null);
const outputs = [[validated(start), flag('--out')]];
if (process.argv.includes('--gamer')) outputs.push([validated(GAMER_START), flag('--gamer')]);
for (const [text, path] of outputs) {
  if (!path) continue;
  writeFileSync(path, text);
  console.log(`wrote ${path}`);
}
