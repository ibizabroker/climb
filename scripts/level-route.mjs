// Finds the inputs that carry a run from waypoint to waypoint in Biome 1, and writes them as a replay.
// usage: node scripts/level-route.mjs <route.json> [--out replay.json] [--hardcore hardcore.json]
// A route is { start: <lantern id, or null for the spawn of a new climb>, hops, end }. A hop is a ledge to stand on,
// { x: [x0, x1], y }, a seed count to reach, { seeds, at: [x, y] }, fixed input, { tokens: 'RP12 R30' }, or a section's
// replay, { replay: <name in scripts/replays> }. `end` idles that many steps. --hardcore also writes the same inputs
// as a hardcore run, checked the same way.
// Coordinates are the whole biome's. The search runs in the whole biome, and the written replay is parsed and played
// again; the tool exits 1 and writes nothing unless that run ends where the search did, with the same lanterns and seeds.
import { readFileSync, writeFileSync } from 'node:fs';
import { runnerImport } from 'vite';

const root = new URL('..', import.meta.url).pathname;
const load = async (path) => (await runnerImport(`${root}${path}`, { root, logLevel: 'error' })).module;
const [{ loadWorld }, { stepRun }, { startRun, NEW_CLIMB, HARDCORE_START }, { startAtLantern }, { DEFAULT_TUNING }, { parseReplay, stringifyReplay }, { playReplay }, { worldNamed }] =
  await Promise.all([
    load('src/level/worlds.ts'),
    load('src/sim/run.ts'),
    load('src/sim/run-types.ts'),
    load('src/sim/lanterns.ts'),
    load('src/sim/tuning.ts'),
    load('src/debug/replay-json.ts'),
    load('src/sim/replay.ts'),
    load('src/game/worlds.ts'),
  ]);

const WORLD = 'biome-1';
const world = loadWorld(WORLD);
const routePath = process.argv[2];
const route = JSON.parse(readFileSync(routePath, 'utf8'));
const tuning = DEFAULT_TUNING;
const frame = (move, jumpHeld, jumpPressed, dash = false) => ({ move, jumpHeld, jumpPressed, dashHeld: dash, dashPressed: dash });
const DIRS = { L: -1, N: 0, R: 1 };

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

const kind = (run) => run.player.mode.kind;
const dead = (run) => kind(run) === 'dead' || run.phase.kind === 'dying';
const decision = (run) => kind(run) === 'grounded' || kind(run) === 'wallSlide';

function play(run, frames, stopAtDecision) {
  let r = run;
  const used = [];
  for (let i = 0; i < frames.length; i++) {
    r = stepRun(r, frames[i], world, tuning);
    used.push(frames[i]);
    if (dead(r)) return { run: r, frames: used, dead: true };
    if (stopAtDecision && i > 2 && decision(r)) break;
  }
  return { run: r, frames: used, dead: false };
}

function* macros(run) {
  const k = kind(run);
  const dirs = [-1, 0, 1];
  const holds = [1, 8, 16, 30, 60];
  if (k === 'grounded') {
    for (const d of [-1, 1]) for (const runUp of [0, 6, 14, 30]) {
      // Walk off without jumping.
      yield { pre: Array(runUp).fill(frame(d, false, false)), hold: 0, air: [d], walk: d };
      for (const h of holds) for (const a of dirs) {
        yield { pre: Array(runUp).fill(frame(d, false, false)), hold: h, air: [a] };
        for (const s of [14]) for (const b of dirs) if (b !== a) yield { pre: Array(runUp).fill(frame(d, false, false)), hold: h, air: [a, s, b] };
      }
    }
    for (const h of holds) for (const a of dirs) yield { pre: [], hold: h, air: [a] };
    for (const h of holds) for (const a of dirs) for (const s of [14]) for (const b of dirs) if (b !== a) yield { pre: [], hold: h, air: [a, s, b] };
  } else {
    const side = run.player.mode.side ?? 0;
    for (const wait of [0, 12]) {
      const pre = Array(wait).fill(frame(side, false, false));
      for (const h of holds) for (const a of dirs) {
        yield { pre, hold: h, air: [a] };
        for (const s of [22]) for (const b of dirs) if (b !== a) yield { pre, hold: h, air: [a, s, b] };
      }
    }
    yield { pre: [], hold: 0, air: [-side], walk: -side };
  }
}

function expand(run, m) {
  let r = run;
  const frames = [];
  for (const f of m.pre) {
    r = stepRun(r, f, world, tuning);
    frames.push(f);
    if (dead(r)) return null;
    if (kind(r) !== kind(run) && !(kind(run) === 'grounded' && kind(r) === 'grounded')) {
      if (m.walk === undefined) return null;
    }
  }
  const [a, s, b] = m.air;
  const airAt = (i) => (s !== undefined && i >= s ? b : a);
  const n = Math.max(m.hold, 1);
  for (let i = 0; i < 260; i++) {
    const jump = m.hold > 0 && i < n;
    const f = frame(m.walk ?? airAt(i), jump, m.hold > 0 && i === 0);
    r = stepRun(r, f, world, tuning);
    frames.push(f);
    if (dead(r)) return null;
    if (i > 2 && decision(r)) break;
  }
  if (!decision(r)) return null;
  return { run: r, frames };
}

const keyOf = (run) => `${kind(run)}:${Math.round(run.player.pos.x * 8)}:${Math.round(run.player.pos.y * 8)}:${run.player.mode.side ?? ''}`;
const atGoal = (run, goal) => goal.seeds !== undefined ? run.taken.filter(Boolean).length >= goal.seeds && decision(run) : kind(run) === 'grounded' && run.player.pos.y === goal.y && run.player.pos.x >= goal.x[0] && run.player.pos.x <= goal.x[1];

/**
 * Beam search over macros, one macro per layer, keeping the `beam` nodes nearest the goal. Returns the shortest of the
 * hits in the first layer that has one (or the next), which is not the shortest route: pruning can drop it.
 */
function solve(run, goal, { depth = 10, beam = 80 } = {}) {
  const score = (r) => goal.seeds !== undefined
    ? Math.abs(goal.at[1] - r.player.pos.y) * 3 + Math.abs(goal.at[0] - r.player.pos.x)
    : Math.abs(goal.y - r.player.pos.y) * 3 + Math.max(0, goal.x[0] - r.player.pos.x, r.player.pos.x - goal.x[1]);
  let layer = [{ run, frames: [] }];
  const seen = new Map([[keyOf(run), 0]]);
  let best = null;
  for (let d = 0; d < depth && layer.length; d++) {
    const next = [];
    for (const node of layer) {
      for (const m of macros(node.run)) {
        const got = expand(node.run, m);
        if (!got) continue;
        const frames = node.frames.concat(got.frames);
        if (best && frames.length >= best.frames.length) continue;
        if (atGoal(got.run, goal)) {
          best = { run: got.run, frames };
          continue;
        }
        const key = keyOf(got.run);
        if ((seen.get(key) ?? Infinity) <= frames.length) continue;
        seen.set(key, frames.length);
        next.push({ run: got.run, frames });
      }
    }
    next.sort((p, q) => score(p.run) - score(q.run) || p.frames.length - q.frames.length);
    layer = next.slice(0, beam);
    if (best && d >= 1) break;
  }
  return best;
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
console.log(`start ${route.start} ${fmt(run)}`);
for (const [i, hop] of route.hops.entries()) {
  let got;
  if (hop.tokens) {
    got = play(run, framesOf(hop.tokens), false);
    if (got.dead) throw new Error(`hop ${i} tokens die at ${fmt(got.run)}`);
  } else if (hop.replay) {
    got = replayHop(run, hop.replay);
    if (!got) {
      console.log(`hop ${i} -> ${hop.replay}: NO START near its lantern from ${fmt(run)} plays it through`);
      process.exit(1);
    }
    console.log(`hop ${i} -> ${hop.replay}: ${got.frames.length} steps`);
  } else {
    const t0 = Date.now();
    got = solve(run, hop, hop.opts);
    if (!got) {
      console.log(`hop ${i} -> ${JSON.stringify(hop)}: NO ROUTE from ${fmt(run)}`);
      process.exit(1);
    }
    console.log(`hop ${i} -> ${JSON.stringify(hop)}: ${got.frames.length} steps, ${Date.now() - t0} ms`);
  }
  all.push(...got.frames);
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
if (process.argv.includes('--hardcore')) outputs.push([validated(HARDCORE_START), flag('--hardcore')]);
for (const [text, path] of outputs) {
  if (!path) continue;
  writeFileSync(path, text);
  console.log(`wrote ${path}`);
}
