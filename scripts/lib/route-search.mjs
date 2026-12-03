// The input search behind scripts/level-route.mjs: macros of stick, jump, and dash input from one standing or
// wall-sliding state to the next, and a beam search over them toward a ledge or a seed count.

export const frame = (move, jumpHeld, jumpPressed, dash = false) => ({ move, jumpHeld, jumpPressed, dashHeld: dash, dashPressed: dash });
const IDLE = frame(0, false, false);
export const kind = (run) => run.player.mode.kind;
export const dead = (run) => kind(run) === 'dead' || run.phase.kind === 'dying';
export const decision = (run) => kind(run) === 'grounded' || kind(run) === 'wallSlide';
/** Whether the step from `prev` to `run` picked up a potion: a new one, or a fresh one in place of the active one. */
export const pickedPotion = (prev, run) => run.potion !== null && (prev.potion === null || run.potion.kind !== prev.potion.kind || run.potion.stepsLeft >= prev.potion.stepsLeft);

export function createSearch({ world, tuning, stepRun }) {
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

  /** Jumps with a dash `dash` steps into the air toward the second stick direction, when the run has a dash to spend. */
  function* dashes(run) {
    if (!run.powers.dash || run.dash.charges === 0) return;
    if (kind(run) === 'grounded') {
      for (const d of [-1, 1]) for (const runUp of [0, 14]) for (const h of [16, 60]) for (const at of [6, 14, 24, 34, 44]) {
        yield { pre: Array(runUp).fill(frame(d, false, false)), hold: h, air: [d, at, d], dash: at };
      }
    } else {
      const side = run.player.mode.side ?? 0;
      for (const h of [10, 16, 60]) for (const at of [4, 10, 18, 26]) for (const dir of [-side, side]) yield { pre: [], hold: h, air: [-side, at, dir], dash: at };
    }
  }

  /** Jumps that spend Wisp's extra jump `again` steps into the air, while Wisp lasts: it ends when the jump is spent. */
  function* wisps(run) {
    if (run.potion?.kind !== 'wisp') return;
    for (const a of [-1, 0, 1]) for (const h of [16, 60]) for (const again of [12, 24, 36]) yield { pre: [], hold: h, air: [a], again };
  }

  function* macros(run, useDash) {
    yield* wisps(run);
    if (useDash) yield* dashes(run);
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

  /**
   * A tree of the steps played from one run, keyed by frame, so macros that start with the same frames step them once.
   * Many macros share a run-up, a hold or a first stretch of air, and the sim is deterministic.
   */
  const tree = (run) => ({ run, next: new Map() });
  const frameKey = (f) => (f.move + 1) * 8 + (f.jumpHeld ? 4 : 0) + (f.jumpPressed ? 2 : 0) + (f.dashPressed ? 1 : 0);
  function stepIn(at, f) {
    const key = frameKey(f);
    let next = at.next.get(key);
    if (next === undefined) at.next.set(key, (next = tree(stepRun(at.run, f, world, tuning))));
    return next;
  }

  /**
   * The frames of macro `m` from the run at the root of `steps`, where `prev` is the frame played the step before: a
   * jump still held from it is let go for a step before the macro presses it again.
   */
  function expand(steps, m, potions = true, prev = IDLE) {
    const run = steps.run;
    let at = steps;
    let r = run;
    const frames = [];
    const letGo = prev.jumpHeld && m.hold > 0 && m.pre.length === 0 ? [frame(prev.move, false, false)] : [];
    for (const f of [...letGo, ...m.pre]) {
      const prev = r;
      at = stepIn(at, f);
      r = at.run;
      frames.push(f);
      if (dead(r) || (!potions && pickedPotion(prev, r))) return null;
      if (kind(r) !== kind(run) && !(kind(run) === 'grounded' && kind(r) === 'grounded')) {
        if (m.walk === undefined) return null;
      }
    }
    const [a, s, b] = m.air;
    const airAt = (i) => (s !== undefined && i >= s ? b : a);
    const n = Math.max(m.hold, 1);
    for (let i = 0; i < 260; i++) {
      const again = m.again !== undefined && i >= m.again && i < m.again + 30;
      // The hold lets go the step before Wisp's press, as a key must.
      const jump = (m.hold > 0 && i < (m.again === undefined ? n : Math.min(n, m.again - 1))) || again;
      const f = frame(m.walk ?? airAt(i), jump, (m.hold > 0 && i === 0) || i === m.again, i === m.dash);
      const prev = r;
      at = stepIn(at, f);
      r = at.run;
      frames.push(f);
      if (dead(r) || (!potions && pickedPotion(prev, r))) return null;
      if (i > 2 && decision(r)) break;
    }
    if (!decision(r)) return null;
    return { run: r, frames };
  }

  const keyOf = (run) => `${kind(run)}:${Math.round(run.player.pos.x * 8)}:${Math.round(run.player.pos.y * 8)}:${run.player.mode.side ?? ''}`;
  const atGoal = (run, goal) => goal.seeds !== undefined ? run.taken.filter(Boolean).length >= goal.seeds && decision(run) : kind(run) === 'grounded' && run.player.pos.y === goal.y && run.player.pos.x >= goal.x[0] && run.player.pos.x <= goal.x[1];

  /**
   * Beam search over macros, one macro per layer, keeping the `beam` nodes nearest the goal. Returns up to `keep` of the
   * hits in the first layer that has one (or the next), shortest first; the shortest is not the shortest route, since
   * pruning can drop it. `prev` is the frame played the step before `run`.
   */
  function solve(run, goal, { depth = 10, beam = 80, dash = false, keep = 1, potions = true, prev = IDLE } = {}) {
    const score = (r) => goal.seeds !== undefined
      ? Math.abs(goal.at[1] - r.player.pos.y) * 3 + Math.abs(goal.at[0] - r.player.pos.x)
      : Math.abs(goal.y - r.player.pos.y) * 3 + Math.max(0, goal.x[0] - r.player.pos.x, r.player.pos.x - goal.x[1]);
    let layer = [{ run, frames: [] }];
    const seen = new Map([[keyOf(run), 0]]);
    const hits = [];
    for (let d = 0; d < depth && layer.length; d++) {
      const next = [];
      for (const node of layer) {
        const steps = tree(node.run);
        for (const m of macros(node.run, dash)) {
          const got = expand(steps, m, potions, node.frames.at(-1) ?? prev);
          if (!got) continue;
          const frames = node.frames.concat(got.frames);
          if (hits.length >= keep && frames.length >= hits[keep - 1].frames.length) continue;
          if (atGoal(got.run, goal)) {
            hits.push({ run: got.run, frames });
            hits.sort((a, b) => a.frames.length - b.frames.length);
            hits.length = Math.min(hits.length, keep);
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
      if (hits.length && d >= 1) break;
    }
    return hits;
  }

  return { play, solve };
}
