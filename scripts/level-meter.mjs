// How hard a stretch of a level is: the share of ordinary attempts that die, one line for the stretch.
// usage: npm run level:meter -- <world> <from> <to> [replay name or .json path, default <world>-clear]   V=1 adds a line per move
// The stretch is the moves of the replay in scripts/replays whose take-off stands from y `from` up to `to`. A move is
// one stretch of the replay between two stands on the ground. From each take-off the meter plays the 56 attempts of
// ATTEMPTS (both ways; jump early or late; tap, full jump, held into a glide, jump-dash-glide, plain wall climb, dash
// climb, a second press in the air, walk off) and sorts where each ends: ok (at or above the replay's landing, or on it
// for a level or falling move), die (thorns or the fall limit), back (settled lower than the take-off) or stay.
// "die here" is the number to read: the deaths of those attempts, leaving out those more than 6 tiles below the move.
// Biome 2 on main reads 35% for 0-121, 62% for 121-151, 71% for 304-341, 6% for 342-408 and 60% for 773-899.
// With a shadow loose, each attempt starts with the replay's shadow and can die on it. An attempt that lands alive but
// wakes no ledge the next move needs still counts as ok, and so does one that lands in the shadow's way.
// It is unreliable under 6 moves, and says so. Re-stitch the clear replay before measuring.
import { readFileSync } from 'node:fs';
import { runnerImport } from 'vite';
import { frame, dead } from './lib/route-search.mjs';

const root = new URL('..', import.meta.url).pathname;
const load = async (path) => (await runnerImport(`${root}${path}`, { root, logLevel: 'error' })).module;
const [{ parseReplay }, { worldNamed }, { loadWorld, worldIdOf }, { startRun }, { stepRun }] = await Promise.all([
  load('src/debug/replay-json.ts'),
  load('src/game/worlds.ts'),
  load('src/level/worlds.ts'),
  load('src/sim/run-types.ts'),
  load('src/sim/run.ts'),
]);

const [id, ...rest] = process.argv.slice(2);
const [from, to] = rest.slice(0, 2).map(Number);
if (!worldIdOf(id) || !Number.isFinite(from) || !Number.isFinite(to)) {
  console.error('usage: npm run level:meter -- <world> <from> <to> [replay name]');
  process.exit(1);
}
const name = rest[2] ?? `${id}-clear`;
const world = loadWorld(id);
const { replay } = parseReplay(readFileSync(name.endsWith('.json') ? name : `${root}scripts/replays/${name}.json`, 'utf8'), worldNamed);
const step = (run, f) => stepRun(run, f, world, replay.tuning);
const gone = (run) => dead(run) || run.phase.kind !== 'playing';
const grounded = (run) => run.player.mode.kind === 'grounded' && run.phase.kind === 'playing';

const REACH = 1.5;
const thorns = world.entities.hazards.map((h) => h.rect);
const nearThorn = ({ x, y }) => thorns.some((r) => x > r.left - REACH && x < r.right + REACH && y + 0.875 > r.bottom - REACH && y < r.top + REACH);

// The replay's trace, and its moves.
const trace = [startRun(world, replay.start)];
for (const f of replay.frames) trace.push(step(trace.at(-1), f));
const moves = [];
for (let i = 1; i < trace.length; i++) {
  if (!grounded(trace[i - 1]) || grounded(trace[i]) || trace[i].phase.kind !== 'playing') continue;
  let j = i;
  while (j < trace.length && !grounded(trace[j]) && !gone(trace[j])) j++;
  if (j >= trace.length || gone(trace[j])) continue;
  const a = trace[i - 1].player.pos, b = trace[j].player.pos;
  if (Math.abs(a.y - b.y) < 0.01 && Math.abs(a.x - b.x) < 1) { i = j; continue; } // a hop on the spot
  let presses = 0, thorn = false;
  for (let k = i - 1; k < j; k++) {
    const f = replay.frames[k];
    if (f.jumpPressed) presses++;
    if (f.dashPressed) presses++;
    if (nearThorn(trace[k + 1].player.pos)) thorn = true;
  }
  moves.push({ i: i - 1, a, b, presses, thorn });
  i = j;
}

/** The ordinary attempts, each (t, run, memory) -> frame. Add an attempt by pushing onto the list. */
function attempts() {
  const out = [];
  for (const d of [-1, 1]) {
    for (const a of [0, 8, 16, 24]) {
      const jump = (hold) => (t) => frame(d, t >= a && t - a < hold, t === a);
      out.push(jump(999), jump(30), jump(8));
      out.push((t) => frame(d, t >= a, t === a, t === a + 40));
      for (const dashBack of [false, true]) out.push((t, run, m) => {
        const mode = run.player.mode;
        if (mode.kind === 'wallSlide' && mode.steps === 4) { m.wj = t; return frame(d, true, true); }
        return frame(d, t >= a && t !== m.wj + 1, t === a, dashBack && m.wj !== undefined && t === m.wj + 20);
      });
    }
    for (const again of [40, 70]) out.push((t) => frame(d, t !== again - 1, t === 0 || t === again)); // a second press in the air
    out.push(() => frame(d, true, false), () => frame(d, false, false));
  }
  return out;
}
const ATTEMPTS = attempts();

function fate(start, y0, b) {
  const tally = { ok: 0, die: 0, back: 0, stay: 0, far: 0 };
  for (const attempt of ATTEMPTS) {
    let run = start, air = false, still = 0;
    const memory = {};
    for (let t = 0; t < 720; t++) {
      run = step(run, still > 0 ? frame(0, false, false) : attempt(t, run, memory));
      if (gone(run)) break;
      if (!grounded(run)) { air = true; still = 0; } else if (air && ++still >= 24) break;
    }
    const { x, y } = run.player.pos;
    const up = b.y > y0 + 0.5;
    const ok = !gone(run) && (up ? y >= b.y - 0.01 : (Math.abs(x - b.x) <= 1.5 && Math.abs(y - b.y) <= 0.5) || y > y0 + 0.5);
    if (gone(run) && y < Math.min(y0, b.y) - 6) tally.far++; // died after falling out of the move
    tally[gone(run) ? 'die' : ok ? 'ok' : y < y0 - 0.5 ? 'back' : 'stay']++;
  }
  return tally;
}

const pct = (n, d) => String(d ? Math.round((100 * n) / d) : 0).padStart(3);
const A = ATTEMPTS.length;
const rows = moves.filter((m) => m.a.y >= from && m.a.y < to);
for (const m of rows) {
  // Take off from the first step of the stand, at most 12 steps back.
  let s = m.i;
  while (s > Math.max(m.i - 12, 0) && grounded(trace[s - 1])) s--;
  m.f = fate(trace[s], m.a.y, m.b);
  if (process.env.V) console.log(`${m.a.y.toFixed(0).padStart(4)}>${m.b.y.toFixed(0).padStart(3)}  x ${m.a.x.toFixed(1).padStart(4)}>${m.b.x.toFixed(1).padStart(4)}  presses ${m.presses}  ${m.thorn ? 'thorn' : '     '}  ok${pct(m.f.ok, A)} die${pct(m.f.die, A)} back${pct(m.f.back, A)} stay${pct(m.f.stay, A)}`);
}
const n = rows.length;
const sum = (g) => rows.reduce((total, r) => total + g(r), 0);
console.log(`${id} ${from}-${to}: moves ${n}${n < 6 ? ' (too few to judge)' : ''}  ok${pct(sum((r) => r.f.ok), n * A)}%  die${pct(sum((r) => r.f.die), n * A)}% (here${pct(sum((r) => r.f.die - r.f.far), n * A)}%)  back${pct(sum((r) => r.f.back), n * A)}%  presses/move ${(sum((r) => r.presses) / n).toFixed(1)}`);
