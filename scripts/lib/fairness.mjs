// The fairness measure behind scripts/route-fairness.mjs and level-route's --fair. It asks two questions of a replay.
//
// The window: how far each jump or dash press can move, and how much a jump's hold can change, while the run still
// lands alive on the ledge it lands on next. A press is judged over its flight, from the ground contact it starts
// from, or is made after, to the next one. The moved press must fire itself: a press too early for the jump buffer,
// made before the jump before it is let go, or moved onto or before the press before it in its flight, fails, as does
// one moved to before the run starts. A reacting player plays the rest of the flight. Each later wall jump fires as
// long after the wall jump becomes possible as the replay's did, and each later dash or jump as long after the press
// before it fired. A wall reached again short of the ledge is jumped off again, up to three times, like the flight's
// last wall jump. The stick follows the replay from the last press, or, if that misses, a search steers it every
// 50 ms. Nothing else is pressed. Early and late are each measured to the full cap at the replay's hold. Timing and
// hold are judged together: a press meets the bar when some aim near the replay's lands for every press time and every
// hold within the bar of it. A press the run lands without, pressing nothing else in the flight, is optional.
//
// The glide: once the run holds the glide, a jump held past its top floats, so letting go is part of the press. Such a
// jump's hold is measured up to the flight's landing, not cut off where the rise ends, and its release must meet the
// bar like its press. A jump that lands before its hold ends takes any longer hold. A press in the air that fires no
// jump is a glide's own press, measured the same way: moved onto a step where it would fire a jump, it fails. A run
// without the glide is measured exactly as before.
//
// The rhythm: in each flight with a wall jump, every wall jump fires a random lateness after it first becomes
// possible, drawn anew for each jump, as a player reacting to each touch of the wall. Through the replay's chain the
// stick follows the replay from the last press, as a practised rhythm does. After the chain's last press the search
// may steer it. A wall reached again short of the ledge is jumped off again, up to three times, each a random lateness
// after it becomes possible. After each of these improvised wall jumps the stick pushes away from the wall just left
// until the feet are up to the ledge's height, and only from there may the search steer it onto the ledge. It reports
// the share of trials that land.
//
// The shadow: a ledge the replay stands on later is awake only if Umbo flew through it first. Once the replay has flown
// through one with the shadow loose, a moved press must land having flown through it too. A press that lands but
// leaves the shadow nearer for the next flight is not failed for it: each flight starts from the replay's own shadow.
// Nor is a ledge used only as a wall.
//
// Cracked rock is the other way round. Where the replay later passes through its place, a moved press must land having
// broken it, or sure to, as the replay had. Where the replay later stands on it and had not yet touched it, a moved press
// must land not having touched it either. Rock broken only to let the wind through is not checked, nor is rock kept
// only as a wall.

import { shadowKey } from './route-search.mjs';

/** The rhythm's bar: the share of trials that must land. */
export const SURVIVE = 0.95;

/** A seeded generator, so a measurement repeats. */
function random(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0;
    return s / 2 ** 32;
  };
}

/**
 * `bar` is in steps: each required press lands for every press time and hold within `bar` steps of some aim. Early,
 * late, and the hold's sides are measured up to 3 * bar steps, for the report.
 */
export function createFairness({ world, tuning, stepRun, activeWorldCopy, shadowStirs, PLAYER_BODY, STEP_HZ, bar, beam = 80 }) {
  const BAR = bar;
  const CAP = 3 * BAR;
  const REACT = Math.round(STEP_HZ / 20);
  const AGAIN = 3;
  const MS = 1000 / STEP_HZ;
  const BUFFER = Math.round(tuning.jumpBufferMs / MS);
  // Past this many steps a held jump rises no differently, so longer holds are the same hold.
  const RISE = Math.ceil(((tuning.jumpVelocity * (1 - tuning.jumpCutMultiplier)) / tuning.gravity) * STEP_HZ) + 2;
  /**
   * The longest hold that differs from a longer one, for a jump pressed at `i` in a flight that lands at `end`. With the
   * glide, a hold floats the fall until the landing, and a hold past it changes nothing.
   */
  const holdStill = (run, i, end) => (run.powers.glide ? end - i + 1 : RISE);
  /** The longest hold measured. A glide's press moved later by up to `CAP` lands later by as much, so it has room. */
  const holdCap = (run, i, end) => holdStill(run, i, end) + (run.powers.glide ? CAP : 0);
  const mode = (run) => run.player.mode;
  const dead = (run) => mode(run).kind === 'dead' || run.phase.kind === 'dying';
  const grounded = (run) => mode(run).kind === 'grounded';
  const launched = (prev, run, via) => mode(run).kind === 'airborne' && mode(run).origin.via === via && (mode(prev).kind !== 'airborne' || mode(prev).origin.via !== via || mode(run).steps < mode(prev).steps);
  const jumpFires = (prev, run) => launched(prev, run, 'jump') || launched(prev, run, 'wallJump');
  const dashed = (prev, run) => mode(run).kind === 'dash' && mode(prev).kind !== 'dash';
  /** Whether a jump press on the step from `prev` to `run` is a glide's: made in the air, and firing no jump. */
  const opensGlide = (prev, run) => mode(run).kind === 'airborne' && !jumpFires(prev, run);
  const frameOf = (move, jumpHeld, jumpPressed, dash) => ({ move, jumpHeld, jumpPressed, dashHeld: dash, dashPressed: dash });
  const canWallJump = (run, move) => launched(run, stepRun(run, frameOf(move, true, true, false), world, tuning), 'wallJump');

  /** The floor under the feet, within a step's fall of them, counting the crumblers and hidden ledges standing then. */
  function floorUnder(run) {
    const { x, y } = run.player.pos;
    const under = activeWorldCopy(run, world).solids.filter((s) => s.left < x + PLAYER_BODY.halfWidth && s.right > x - PLAYER_BODY.halfWidth && s.top <= y + 1e-6 && s.top > y - 0.6);
    return under.length ? under.reduce((a, b) => (b.top > a.top ? b : a)) : null;
  }
  /** Whether the feet stand on `ledge`. */
  const standsOn = (run, ledge) => grounded(run) && run.player.pos.y === ledge.top && run.player.pos.x > ledge.left - PLAYER_BODY.halfWidth && run.player.pos.x < ledge.right + PLAYER_BODY.halfWidth;

  /** Whether the shadow in `run` has woken the hidden `platform`, or broken it if cracked, or will where it walks next. */
  const stirs = ({ sick }, platform) => sick !== undefined && (sick.woken[platform.index] || sick.path.some((at) => shadowStirs(at, platform)));
  const inside = ({ player: { pos } }, { left, right, bottom, top }) => pos.x + PLAYER_BODY.halfWidth > left && pos.x - PLAYER_BODY.halfWidth < right && pos.y + PLAYER_BODY.height > bottom && pos.y < top;

  /** The replay's presses, each with its flight and how a reacting player would time it after the press before. */
  function read(start, frames) {
    const trace = [];
    for (let run = start, i = 0; i < frames.length; i++) trace.push((run = stepRun(run, frames[i], world, tuning)));
    const before = (i) => (i === 0 ? start : trace[i - 1]);
    // A step on a floor, or a jump off one. A coyote jump, past the floor's edge, does not count, nor does a jump out
    // of a dash, which belongs to the dash's flight.
    const contact = (t) => grounded(trace[t]) || (launched(before(t), trace[t], 'jump') && mode(before(t)).kind !== 'dash' && floorUnder(trace[t]) !== null);

    // The last step the replay needs each hidden platform stirred, and the last it needs each cracked one whole.
    const stirredTill = new Map();
    const wholeTill = new Map();
    if (trace.some((run) => run.sick)) for (const hidden of world.entities.hidden) {
      stirredTill.set(hidden, trace.findLastIndex((run) => (hidden.cracked ? run.sick?.woken[hidden.index] && inside(run, hidden.rect) : standsOn(run, hidden.rect))));
      if (hidden.cracked) wholeTill.set(hidden, trace.findLastIndex((run) => !run.sick?.woken[hidden.index] && standsOn(run, hidden.rect)));
    }

    const presses = [];
    for (let i = 0; i < frames.length; i++) {
      const f = frames[i];
      if (!f.jumpPressed && !f.dashPressed) continue;
      const dash = !f.jumpPressed;
      let fire = null;
      for (let t = i; t < Math.min(frames.length, i + BUFFER + 1) && fire === null; t++) {
        if (dash ? dashed(before(t), trace[t]) : jumpFires(before(t), trace[t])) fire = t;
        if (t > i && (frames[t].jumpPressed || frames[t].dashPressed)) break;
      }
      // A press in the air that fires no jump opens the glide, once the run holds it.
      const glide = fire === null && !dash && trace[i].powers.glide && mode(trace[i]).kind === 'airborne';
      if (glide) fire = i;
      if (fire === null) continue;
      let hold = 0;
      if (!dash) while (i + hold < frames.length && frames[i + hold].jumpHeld && (hold === 0 || !frames[i + hold].jumpPressed)) hold++;
      let end = fire + 1;
      while (end < trace.length && !contact(end)) end++;
      if (end >= trace.length) continue;
      const ledge = floorUnder(trace[end]);
      const neededAfter = (till, stirred) => [...till].filter(([hidden, last]) => last > end && stirs(trace[end], hidden) === stirred).map(([hidden]) => hidden);
      const goal = { x: trace[end].player.pos.x, y: ledge.top, ledge, stirred: neededAfter(stirredTill, true), whole: neededAfter(wholeTill, false) };
      const kind = dash ? 'dash' : glide ? 'glide' : launched(before(fire), trace[fire], 'wallJump') ? 'wall jump' : 'jump';
      const cap = holdCap(trace[fire], i, end);
      presses.push({ i, fire, kind, hold: dash ? 0 : Math.min(hold, cap), cap, still: holdStill(trace[fire], i, end), end, goal });
    }
    for (const [n, p] of presses.entries()) {
      const prev = presses[n - 1];
      p.prev = prev?.end === p.end ? prev : null;
      p.release = prev && prev.kind !== 'dash' ? prev.i + prev.hold : -1;
      p.cue = p.kind === 'wall jump' ? 'wall' : 'fire';
      if (p.cue === 'wall') {
        let first = p.i;
        while (first - 1 > p.release && canWallJump(before(first - 1), frames[first - 1].move)) first--;
        p.delay = p.i - first;
      } else {
        p.delay = p.prev ? p.i - p.prev.fire : 0;
      }
    }
    return { before, presses };
  }

  function createJudge(frames, { before, presses }) {
    /**
     * The presses after `p` in its flight, then, if the flight wall jumps, as many more wall jumps like its last as
     * `AGAIN`: a player who reaches a wall still short of the ledge jumps off it again.
     */
    const later = (p) => {
      const rest = presses.filter((q) => q.prev && q.i > p.i && q.end === p.end);
      const wall = [p, ...rest].findLast((q) => q.cue === 'wall');
      return wall ? [...rest, ...Array(AGAIN).fill({ ...wall, again: true })] : rest;
    };

    /**
     * 1 when the run stands on the goal ledge, -1 when it dies or lands anywhere else, 0 while it is on its way. Before it
     * leaves the ground it is on its way, unless the goal is the ledge it stands on.
     */
    function judge(p, run, left) {
      if (dead(run)) return -1;
      if (!grounded(run)) return 0;
      if (standsOn(run, p.goal.ledge)) return p.goal.stirred.every((hidden) => stirs(run, hidden)) && !p.goal.whole.some((hidden) => stirs(run, hidden)) ? 1 : -1;
      return left ? -1 : 0;
    }

    /**
     * The run at step `at`, where press `p` is made, after standing (`wait`) or running on from its replay time; null if
     * the run dies first, or if `at` is no place for the press: before the run starts, on or before the step the press before
     * it in its flight fires, which would make it another flight's press, or, for a jump, before the jump before it is let go.
     */
    function lead(p, at, wait) {
      if (at < 0 || (p.prev && at <= p.prev.fire) || (p.kind !== 'dash' && at <= p.release)) return null;
      const first = Math.min(p.i, at);
      let run = before(first);
      let left = !grounded(run);
      for (let t = first; t < at; t++) {
        const move = wait ? (frames[p.i - 1]?.move ?? 0) : frames[t].move;
        run = stepRun(run, frameOf(move, t < p.release, false, false), world, tuning);
        left ||= !grounded(run);
        if (dead(run)) return null;
      }
      return { run, left };
    }

    /**
     * One step of the reacting player from `node`. `stick` is the stick, or undefined to follow the replay from the last
     * press. Returns the next node and the verdict on it.
     */
    function advance(p, script, node, stick) {
      const { t } = node;
      const next = { ...node, t: t + 1 };
      const q = node.fired ? script[node.k] : null;
      const anchor = node.fired ? node.fireIdx + (t - node.fireT) : p.i + (t - node.at);
      const replayMove = (i) => frames[Math.max(0, Math.min(i, frames.length - 1))].move;
      let move = stick ?? replayMove(q && (!q.again || node.zigzag) ? Math.min(anchor, q.i - 1) : anchor);
      if (node.away && node.run.player.pos.y < p.goal.y) move = node.away;
      let jumpPressed = false;
      let dash = false;
      if (!node.fired && t === node.at && !node.none) {
        if (p.kind === 'dash') dash = true;
        else {
          jumpPressed = true;
          next.holdEnd = t + node.hold;
        }
      }
      if (q && (q.kind === 'dash' || t > node.holdEnd)) {
        let press = false;
        if (q.cue === 'wall') {
          if (node.since === null && canWallJump(node.run, move)) next.since = 0;
          if (next.since !== null) {
            press = next.since >= node.delays[node.k];
            next.since = press ? null : next.since + 1;
          }
        } else press = t - node.fireT >= node.delays[node.k];
        if (press) {
          if (stick === undefined) move = replayMove(q.i);
          if (q.kind === 'dash') dash = true;
          else {
            jumpPressed = true;
            next.holdEnd = t + q.hold;
          }
          next.k = node.k + 1;
          next.fireT = t;
          next.fireIdx = q.i;
        }
      }
      const run = stepRun(node.run, frameOf(move, jumpPressed || t < next.holdEnd, jumpPressed, dash), world, tuning);
      next.run = run;
      next.left = node.left || !grounded(run);
      if (node.zigzag) {
        const improvised = jumpPressed && q?.again;
        if ((improvised || node.buffered > 0) && launched(node.run, run, 'wallJump')) {
          next.away = -mode(run).origin.from;
          next.buffered = 0;
        } else next.buffered = improvised ? BUFFER : Math.max(0, node.buffered - 1);
      }
      if (!node.fired) {
        if (p.kind === 'glide' ? t === node.at && opensGlide(node.run, run) : t >= node.at && (p.kind === 'dash' ? dashed(node.run, run) : jumpFires(node.run, run))) {
          next.fired = true;
          next.fireT = t;
          next.fireIdx = p.fire;
        } else if (t >= node.at + (p.kind === 'glide' ? 0 : BUFFER)) return { node: next, verdict: -1 };
      }
      return { node: next, verdict: t >= p.i || node.none ? judge(p, run, next.left) : dead(run) ? -1 : 0 };
    }

    /** Steers the flight from `start`, a stick choice every REACT steps, with the script's presses as the player reacts. */
    function steer(p, script, start, stop) {
      const rocks = [...p.goal.stirred, ...p.goal.whole].filter(({ cracked }) => cracked);
      const key = (n) => {
        const r = n.run;
        return `${n.fired}:${n.k}:${n.since}:${n.away}:${n.buffered}:${Math.max(0, n.holdEnd - n.t)}:${Math.min(n.t - n.fireT, 60)}:${mode(r).kind}${mode(r).side ?? ''}:${Math.min(mode(r).steps ?? 0, 20)}:${Math.round(r.player.pos.x * 6)}:${Math.round(r.player.pos.y * 6)}:${Math.round(r.player.vel.x)}:${Math.round(r.player.vel.y)}:${r.dash.charges}${shadowKey(r, Infinity)}${rocks.map((rock) => (stirs(r, rock) ? 'x' : '-')).join('')}`;
      };
      // Height first: a node below the ledge is scored by the climb left, so the beam keeps climbers over nodes that
      // hover beside the ledge's lip; above it, by the way across.
      const dist = (r) => {
        const below = p.goal.y + 0.5 - r.player.pos.y;
        return below > 0 ? below * 3 + 4 : Math.abs(r.player.pos.x - p.goal.x);
      };
      let layer = [start];
      const seen = new Set();
      while (layer.length && layer[0].t < stop) {
        const next = [];
        for (const node of layer) {
          for (const stick of [-1, 0, 1]) {
            let n = node;
            let verdict = 0;
            for (let s = 0; s < REACT && !verdict; s++) ({ node: n, verdict } = advance(p, script, n, stick));
            if (verdict === 1) return true;
            if (verdict === -1) continue;
            const k = key(n);
            if (seen.has(k)) continue;
            seen.add(k);
            next.push(n);
          }
        }
        next.sort((a, b) => dist(a.run) - dist(b.run));
        layer = next.slice(0, beam);
      }
      return false;
    }

    /**
     * Whether the reacting player lands press `p`'s flight with the press made at `at` and held `hold` steps (or not made,
     * with `none`), and each later press of the flight `delays[k]` steps after its cue. The search steers from the step
     * after the press. With `rhythm`, it steers only once the flight's last press is made, and after each wall jump of
     * the reacting player's own the stick pushes away from the wall it left until the feet are up to the ledge.
     */
    function lands(p, { at, hold = p.hold, none = false, delays, rhythm = false }) {
      // Without the press, nothing is pressed in its place: a later press of the flight would only stand in for it.
      const script = none ? [] : later(p);
      const stop = p.end + Math.max(0, at - p.i) + STEP_HZ;
      for (const wait of at > p.i ? [false, true] : [false]) {
        const led = lead(p, at, wait);
        if (!led) continue;
        const start = { run: led.run, left: led.left, t: at, at, hold, none, fired: none, k: 0, since: null, fireT: none ? at : -1, fireIdx: p.i, holdEnd: none ? -1 : p.release, delays, zigzag: rhythm, away: null, buffered: 0 };
        let node = start;
        let verdict = 0;
        while (!verdict && node.t < stop) ({ node, verdict } = advance(p, script, node, undefined));
        if (verdict === 1) return true;
        // The search never steers before the press is made, so it never chooses how the measured press is made.
        let made = start;
        do ({ node: made, verdict } = advance(p, script, made, undefined));
        while (!verdict && rhythm && made.t < stop && !(made.fired && (made.k >= script.length || script[made.k].again)));
        if (!verdict && steer(p, script, made, stop)) return true;
      }
      return false;
    }

    return { later, lands };
  }

  /**
   * The press times that land at each hold within 2 * bar steps of the replay's: for each, the run of shifts, up to the
   * cap either way, around the shift within the bar of the replay's press that lands first. Holds are tried outward
   * from the replay's, and each way stops at the first hold with no press time that lands. A dash has one hold.
   */
  function windows(works, p) {
    const seeds = [0, ...Array.from({ length: BAR }, (_, k) => [k + 1, -k - 1]).flat()];
    const out = new Map();
    const span = (h) => {
      if (out.has(h)) return out.get(h);
      const seed = seeds.find((s) => works(s, h));
      let found = null;
      if (seed !== undefined) {
        let lo = seed;
        let hi = seed;
        while (lo > -CAP && works(lo - 1, h)) lo--;
        while (hi < CAP && works(hi + 1, h)) hi++;
        found = { lo, hi };
      }
      out.set(h, found);
      return found;
    };
    if (p.kind === 'dash') span(0);
    else for (const dir of [1, -1]) for (let n = dir === 1 ? 0 : 1; n <= 2 * BAR && p.hold + dir * n >= 1 && span(Math.min(p.hold + dir * n, p.cap)); n++);
    return new Map([...out].filter(([, v]) => v));
  }

  /**
   * The largest k up to the bar for which some aim within the bar of the replay's press and hold lands at every press
   * time and hold within k steps of it.
   */
  function joint(spans, p) {
    const at = (h) => (p.kind === 'dash' ? spans.get(0) : h >= 1 ? spans.get(Math.min(h, p.cap)) : undefined);
    const fits = (s0, h0, k) => {
      for (let h = h0 - k; h <= h0 + k; h++) {
        const span = at(h);
        if (!span || span.lo > s0 - k || span.hi < s0 + k) return false;
        if (p.kind === 'dash') break;
      }
      return true;
    };
    for (let k = BAR; k >= 0; k--) {
      for (let s0 = -BAR; s0 <= BAR; s0++) for (let h0 = p.hold - BAR; h0 <= p.hold + BAR; h0++) if (fits(s0, h0, k)) return k;
    }
    return -1;
  }

  /**
   * Measures the presses of `frames` played from `start` whose run stands between `from` and `to` when they are made,
   * and from step `after` on. `onRow` sees each row as it is measured; `stopAtBelow` ends at the first row below the bar.
   */
  function measure(start, frames, { from = -Infinity, to = Infinity, after = 0, onRow = () => {}, stopAtBelow = false } = {}) {
    const replay = read(start, frames);
    const { before, presses } = replay;
    const { later, lands } = createJudge(frames, replay);
    const rows = [];
    for (const p of presses) {
      const y = before(p.i).player.pos.y;
      if (y < from || y > to || p.i < after) continue;
      const x = before(p.i).player.pos.x;
      const delays = later(p).map((q) => q.delay);
      let row;
      if (lands(p, { at: p.i, none: true, delays })) {
        row = { p, x, y, optional: true };
      } else {
        const tried = new Map();
        const works = (s, h) => {
          const key = `${s}:${h}`;
          if (!tried.has(key)) tried.set(key, lands(p, { at: p.i + s, hold: h, delays }));
          return tried.get(key);
        };
        const spans = windows(works, p);
        const own = spans.get(p.hold);
        const early = own && own.lo <= 0 && own.hi >= 0 ? Math.abs(own.lo) : 0;
        const late = own && own.lo <= 0 && own.hi >= 0 ? own.hi : 0;
        const covers = (h) => (spans.get(Math.min(h, p.cap))?.lo ?? 1) <= 0 && (spans.get(Math.min(h, p.cap))?.hi ?? -1) >= 0;
        const side = (dir) => {
          let n = 0;
          while (n < 2 * BAR && p.hold + dir * (n + 1) >= 1 && covers(p.hold + dir * (n + 1))) n++;
          return n;
        };
        const holdShort = p.kind === 'dash' ? null : side(-1);
        const holdLong = p.kind === 'dash' ? null : side(1);
        const k = joint(spans, p);
        row = { p, x, y, early, late, holdShort, holdLong, full: p.kind !== 'dash' && p.hold + holdLong >= p.still, joint: k, below: k < BAR };
      }
      rows.push(row);
      onRow(row);
      if (stopAtBelow && row.below) break;
    }
    return { rows, presses: presses.length };
  }

  /**
   * For each flight of `frames` with a wall jump, leaving from between `from` and `to` from step `after` on: the share
   * of `trials` that land when every wall jump fires 0 to `late` steps after it first becomes possible.
   * `stopAtBelow` ends at the first flight below the bar, as soon as enough of its trials miss to put it there.
   */
  function rhythm(start, frames, { from = -Infinity, to = Infinity, after = 0, late = BAR, trials = 100, seed = 7, onFlight = () => {}, stopAtBelow = false } = {}) {
    const replay = read(start, frames);
    const { before, presses } = replay;
    const { later, lands } = createJudge(frames, replay);
    const flights = [];
    for (const p of presses) {
      if (p.prev || p.i < after) continue;
      const y = before(p.i).player.pos.y;
      const rest = later(p);
      const walls = [p, ...rest].filter((q) => q.cue === 'wall' && !q.again).length;
      if (y < from || y > to || walls === 0) continue;
      const rnd = random(seed);
      const draw = () => Math.floor(rnd() * (late + 1));
      const tried = new Map();
      let landed = 0;
      for (let n = 0; n < trials; n++) {
        const shift = p.cue === 'wall' ? draw() - p.delay : 0;
        const delays = rest.map((q) => (q.cue === 'wall' ? draw() : q.delay));
        const key = `${shift}|${delays}`;
        if (!tried.has(key)) tried.set(key, lands(p, { at: p.i + shift, delays, rhythm: true }));
        if (tried.get(key)) landed++;
        else if (stopAtBelow && n + 1 - landed > (1 - SURVIVE) * trials) break;
      }
      const flight = { p, x: before(p.i).player.pos.x, y, walls, landed, trials, below: landed < SURVIVE * trials };
      flights.push(flight);
      onFlight(flight);
      if (stopAtBelow && flight.below) break;
    }
    return flights;
  }

  return { measure, rhythm, BAR, CAP, MS };
}
