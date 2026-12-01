// Finds the inputs that carry a run from waypoint to waypoint in Biome 1, and writes them as a replay.
// usage: node scripts/level-route.mjs <route.json> [--out replay.json]
// A route is { start: <lantern id>, hops, end }. A hop is a ledge to stand on, { x: [x0, x1], y },
// a seed count to reach, { seeds, at: [x, y] }, or fixed input, { tokens: 'RP12 R30' }. `end` idles that many steps.
// Coordinates are the whole biome's. The search runs in the whole biome, and the written replay is parsed and played
// again; the tool exits 1 and writes nothing unless that run ends where the search did, with the same lanterns and seeds.
import { readFileSync, writeFileSync } from 'node:fs';
import { runnerImport } from 'vite';

const root = new URL('..', import.meta.url).pathname;
const load = async (path) => (await runnerImport(`${root}${path}`, { root, logLevel: 'error' })).module;
const [{ loadWorld }, { stepRun }, { startRun }, { startAtLantern }, { DEFAULT_TUNING }, { parseReplay, stringifyReplay }, { playReplay }, { worldNamed }] =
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

const fmt = (run) => `(${run.player.pos.x.toFixed(2)}, ${run.player.pos.y.toFixed(2)}) ${kind(run)} step ${run.step}`;

const start = startAtLantern(world, route.start);
if (!start) throw new Error(`no lantern ${route.start}`);
let run = startRun(world, start);
const all = [];
console.log(`start ${route.start} ${fmt(run)}`);
for (const [i, hop] of route.hops.entries()) {
  let got;
  if (hop.tokens) {
    got = play(run, framesOf(hop.tokens), false);
    if (got.dead) throw new Error(`hop ${i} tokens die at ${fmt(got.run)}`);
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

const text = `${stringifyReplay({ world: WORLD, tuning, start, frames: all }, world)}\n`;
const parsed = parseReplay(text, worldNamed);
const trace = playReplay(parsed.replay, parsed.world);
const ending = (r, deaths) => ({ x: r.player.pos.x, y: r.player.pos.y, deaths, lit: r.lit.join(), taken: r.taken.join() });
const deaths = trace.filter((r, i) => kind(r) === 'dead' && (i === 0 || kind(trace[i - 1]) !== 'dead')).length;
const searched = ending(run, 0);
const replayed = ending(trace.at(-1), deaths);
const differs = Object.keys(searched).filter((key) => searched[key] !== replayed[key]);
if (differs.length) {
  for (const key of differs) console.log(`replay ${key} is ${replayed[key]}, the search ended at ${searched[key]}`);
  process.exit(1);
}
console.log('the written replay ends where the search did');
const out = process.argv[process.argv.indexOf('--out') + 1];
if (process.argv.includes('--out')) {
  writeFileSync(out, text);
  console.log(`wrote ${out}`);
}
