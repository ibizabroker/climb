// The fairness measure behind scripts/route-fairness.mjs and level-route's --fair: how far each jump or dash press of
// a run can move, and how much a jump's hold can change, while the run still lands alive on the ledge it lands on next.
//
// A press is judged over its flight: from the ground contact it starts from, or is made after, to the next one. A moved
// press keeps every input before it, or waits with the last one (as if the player waited or ran on a little), and keeps
// the presses later in the same flight. If those inputs miss the ledge, a search steers the rest of the flight, a stick
// choice every 50 ms, with the same kinds of press the flight had, as a player reacts. A press the run lands without is
// optional and never fails the bar, as is a hop that lands back on its own ledge. A press's window is the run of press
// times around the run's own that land, since a player aims for the middle of it, not for one step. A hold length counts
// when some press time within the bar's half window lands with it, as a player who holds longer presses a little earlier
// or later.

export const width = (w) => w.minus + w.plus;

/**
 * `bar` is in steps: each required press lands over a window of 2 * bar press times, a jump over a window of 2 * bar
 * hold lengths, and no flight needs two presses with windows under 3 * bar.
 */
export function createFairness({ world, tuning, stepRun, activeWorldCopy, PLAYER_BODY, STEP_HZ, bar, beam = 80 }) {
  const BAR = bar;
  const WIDTH = 2 * BAR;
  const SNUG = 3 * BAR;
  const REACT = 6;
  const BEAM = beam;
  const MS = 1000 / STEP_HZ;
  const mode = (run) => run.player.mode;
  const dead = (run) => mode(run).kind === 'dead' || run.phase.kind === 'dying';
  const grounded = (run) => mode(run).kind === 'grounded';
  const launched = (prev, run, via) => mode(run).kind === 'airborne' && mode(run).origin.via === via && (mode(prev).kind !== 'airborne' || mode(prev).origin.via !== via || mode(run).steps < mode(prev).steps);
  const jumpFires = (prev, run) => launched(prev, run, 'jump') || launched(prev, run, 'wallJump');
  const dashed = (prev, run) => mode(run).kind === 'dash' && mode(prev).kind !== 'dash';
  /** The top of the floor under the feet, within a step's fall of them, counting the crumblers and hidden ledges standing then. */
  function floorUnder(run) {
    const { x, y } = run.player.pos;
    const tops = activeWorldCopy(run, world).solids.filter((s) => s.left < x + PLAYER_BODY.halfWidth && s.right > x - PLAYER_BODY.halfWidth && s.top <= y + 1e-6 && s.top > y - 0.6).map((s) => s.top);
    return tops.length ? Math.max(...tops) : null;
  }

  /**
   * Measures the presses of `frames` played from `start` whose run stands between `from` and `to` when they are made,
   * and from step `after` on. `onRow` sees each row as it is measured; `stopAtBelow` ends at the first row below the bar.
   */
  function measure(start, frames, { from = -Infinity, to = Infinity, after = 0, onRow = () => {}, stopAtBelow = false } = {}) {
    const trace = [];
    for (let run = start, i = 0; i < frames.length; i++) trace.push((run = stepRun(run, frames[i], world, tuning)));
    const before = (i) => (i === 0 ? start : trace[i - 1]);

    /**
     * A step that stands on a floor, or jumps off one. A coyote jump, past the floor's edge, does not count, nor does a jump
     * out of a dash, which belongs to the dash's flight.
     */
    const contact = (t) =>
      grounded(trace[t]) || (launched(before(t), trace[t], 'jump') && mode(before(t)).kind !== 'dash' && floorUnder(trace[t]) !== null);

    /** Each press that did something: the step it fired, and the flight it belongs to, ending at the next ground contact. */
    const presses = [];
    const buffer = Math.round(tuning.jumpBufferMs / MS);
    for (let i = 0; i < frames.length; i++) {
      const f = frames[i];
      if (!f.jumpPressed && !f.dashPressed) continue;
      const dash = !f.jumpPressed;
      let fire = null;
      for (let t = i; t < Math.min(frames.length, i + buffer + 1) && fire === null; t++) {
        const prev = before(t);
        if (dash ? dashed(prev, trace[t]) : jumpFires(prev, trace[t])) fire = t;
        if (t > i && (frames[t].jumpPressed || frames[t].dashPressed)) break;
      }
      if (fire === null) continue;
      let hold = 0;
      if (!dash) while (i + hold < frames.length && frames[i + hold].jumpHeld && (hold === 0 || !frames[i + hold].jumpPressed)) hold++;
      let end = fire + 1;
      while (end < trace.length && !contact(end)) end++;
      if (end >= trace.length) continue;
      const goal = { x: trace[end].player.pos.x, y: floorUnder(trace[end]) };
      const kind = dash ? 'dash' : launched(before(fire), trace[fire], 'wallJump') ? 'wall jump' : 'jump';
      presses.push({ i, fire, kind, hold, end, goal });
    }

    const strip = (f) => ({ ...f, jumpPressed: false, jumpHeld: false, dashPressed: false, dashHeld: false });

    /**
     * The inputs with press `p` moved by `shift` and held `hold` steps (0: no press), and every press that fires at or after
     * the flight's end taken out. `wait` fills a later press with the input before it instead of the inputs after it.
     */
    function variant(p, shift, hold, wait) {
      const out = frames.slice(0, p.end + STEP_HZ);
      for (const q of presses) if (q.i > p.i && q.fire >= p.end) for (let t = q.i; t < q.i + Math.max(q.hold, 1) && t < out.length; t++) out[t] = strip(out[t]);
      const span = p.kind === 'dash' ? 1 : p.hold;
      for (let t = p.i; t < p.i + span; t++) out[t] = p.kind === 'dash' ? { ...out[t], dashPressed: false, dashHeld: false } : strip(out[t]);
      if (wait && shift > 0) out.splice(p.i, 0, ...Array(shift).fill(strip(frames[Math.max(0, p.i - 1)])));
      const at = p.i + shift;
      for (let t = at; t < at + (p.kind === 'dash' ? 1 : hold) && t < out.length; t++) {
        out[t] = p.kind === 'dash' ? { ...out[t], dashPressed: t === at, dashHeld: true } : { ...out[t], jumpHeld: true, jumpPressed: t === at };
      }
      return { input: out, first: Math.max(0, Math.min(p.i, at)), at };
    }

    /** 1 when the run stands on the goal ledge, -1 when it stands anywhere else or dies, 0 while it is still on its way. */
    function judge(p, run, left) {
      if (dead(run)) return -1;
      if (!grounded(run) || !(left || p.goal.y === before(p.i).player.pos.y)) return 0;
      return run.player.pos.y === p.goal.y && Math.abs(run.player.pos.x - p.goal.x) < 4 ? 1 : -1;
    }

    /** Plays `input` from step `first`; returns the run at step `stop` if it gets there undecided, else the verdict. */
    function playFrom(p, input, first, stop) {
      let run = before(first);
      let left = !grounded(run);
      for (let t = first; t < Math.min(input.length, stop); t++) {
        run = stepRun(run, input[t], world, tuning);
        left ||= !grounded(run);
        const v = t >= p.i ? judge(p, run, left) : dead(run) ? -1 : 0;
        if (v) return { verdict: v };
      }
      return { run, left };
    }

    const later = (p) => presses.filter((q) => q.i > p.i && q.fire < p.end);

    /** Steers the flight from `run`: a stick choice every REACT steps, with the jump held to `heldUntil`, and the presses this flight's later presses allow. */
    function steer(p, run, left, step, heldUntil) {
      const extra = later(p);
      // The flight's own jumps, this press's included, so a missed wall jump can be followed by another as a player would.
      const holds = [p, ...extra].filter((q) => q.kind !== 'dash').map((q) => q.hold);
      const jumpHolds = holds.length ? [...new Set([Math.min(...holds), Math.max(...holds)])] : [];
      const canDash = extra.some((q) => q.kind === 'dash');
      const key = (r, t, held) =>
        `${mode(r).kind}${mode(r).side ?? ''}:${Math.min(mode(r).steps ?? 0, 20)}:${Math.max(0, held - t)}:${Math.round(r.player.pos.x * 6)}:${Math.round(r.player.pos.y * 6)}:${Math.round(r.player.vel.x)}:${Math.round(r.player.vel.y)}:${r.dash.charges}`;
      // Height first: a node below the ledge is scored by the climb left, so the beam keeps climbers over nodes that hover
      // beside the ledge's lip; above it, by the way across.
      const dist = (r) => {
        const below = p.goal.y + 0.5 - r.player.pos.y;
        return below > 0 ? below * 3 + 4 : Math.abs(r.player.pos.x - p.goal.x);
      };
      let layer = [{ run, left, t: step, held: heldUntil }];
      const seen = new Set();
      const limit = p.end - p.i + 2 * STEP_HZ;
      for (let n = 0; n * REACT < limit && layer.length; n++) {
        const next = [];
        for (const node of layer) {
          const options = [];
          const press = { move: 0, jumpHeld: true, jumpPressed: true, dashHeld: false, dashPressed: false };
          const jumps = jumpHolds.length && jumpFires(node.run, stepRun(node.run, press, world, tuning)) ? jumpHolds : [];
          for (const move of [-1, 0, 1]) {
            options.push({ move, press: null });
            for (const hold of jumps) options.push({ move, press: 'jump', hold });
            if (canDash && node.run.dash.charges > 0 && move !== 0) options.push({ move, press: 'dash' });
          }
          for (const o of options) {
            let r = node.run;
            let left = node.left;
            const held = o.press === 'jump' ? node.t + o.hold : node.held;
            let verdict = 0;
            for (let s = 0; s < REACT && !verdict; s++) {
              const t = node.t + s;
              const f = { move: o.move, jumpHeld: t < held, jumpPressed: o.press === 'jump' && s === 0, dashHeld: o.press === 'dash' && s === 0, dashPressed: o.press === 'dash' && s === 0 };
              r = stepRun(r, f, world, tuning);
              left ||= !grounded(r);
              verdict = judge(p, r, left);
            }
            if (verdict === 1) return true;
            if (verdict === -1) continue;
            const k = key(r, node.t + REACT, held);
            if (seen.has(k)) continue;
            seen.add(k);
            next.push({ run: r, left, t: node.t + REACT, held });
          }
        }
        next.sort((a, b) => dist(a.run) - dist(b.run));
        layer = next.slice(0, BEAM);
      }
      return false;
    }

    /** Whether the run lands on the press's ledge with the press moved by `shift` and held `hold` steps. */
    function works(p, shift, hold) {
      for (const wait of shift > 0 ? [false, true] : [false]) {
        const v = variant(p, shift, hold, wait);
        const played = playFrom(p, v.input, v.first, p.end + Math.max(shift, 0) + STEP_HZ);
        if (played.verdict === 1) return true;
        const steered = playFrom(p, v.input, v.first, v.at + 1);
        let heldUntil = v.at + hold;
        if (p.kind === 'dash') for (heldUntil = v.at; v.input[heldUntil]?.jumpHeld; ) heldUntil++;
        if (!steered.verdict && steer(p, steered.run, steered.left, v.at + 1, heldUntil)) return true;
      }
      return false;
    }

    /** How many steps, up to `cap`, a change can grow one step at a time while the run still lands on its ledge. */
    function reach(test, cap) {
      let n = 0;
      while (n < cap && test(n + 1)) n++;
      return n;
    }

    /** The steps a change can take one way, then the other, until together they make `cap`. */
    function window(test, cap) {
      const plus = reach((n) => test(n), cap);
      return { minus: reach((n) => test(-n), cap - plus), plus };
    }

    const rows = [];
    for (const p of presses) {
      const y = before(p.i).player.pos.y;
      if (y < from || y > to || p.i < after) continue;
      const x = before(p.i).player.pos.x;
      const sameLedge = p.goal.y === y && p.kind === 'jump';
      let row;
      if (sameLedge || playFrom(p, variant(p, 0, 0, false).input, p.i, p.end + STEP_HZ).verdict === 1) {
        row = { p, x, y, optional: true };
      } else {
        const timing = window((n) => works(p, n, p.hold), SNUG);
        const shifts = [0, ...Array.from({ length: BAR }, (_, k) => [k + 1, -k - 1]).flat()];
        const holds = (h) => h >= 1 && shifts.some((k) => works(p, k, h));
        const hold = p.kind === 'dash' ? null : window((n) => holds(p.hold + n), WIDTH);
        const snug = rows.find((r) => r.p.end === p.end && r.timing && width(r.timing) < SNUG);
        const chained = width(timing) < SNUG && snug !== undefined;
        row = { p, x, y, timing, hold, chained, below: width(timing) < WIDTH || (hold !== null && width(hold) < WIDTH) || chained };
      }
      rows.push(row);
      onRow(row);
      if (stopAtBelow && row.below) break;
    }
    return { rows, presses: presses.length };
  }

  return { measure, WIDTH, SNUG, MS };
}
