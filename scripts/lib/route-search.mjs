// The input search behind scripts/level-route.mjs: macros of stick, jump, and dash input from one standing or
// wall-sliding state to the next, and a beam search over them toward a ledge or a seed count.

export const frame = (move, jumpHeld, jumpPressed, dash = false) => ({ move, jumpHeld, jumpPressed, dashHeld: dash, dashPressed: dash });
const IDLE = frame(0, false, false);
const frameKey = (move, jumpHeld, jumpPressed, dash) => (move + 1) * 8 + (jumpHeld ? 4 : 0) + (jumpPressed ? 2 : 0) + (dash ? 1 : 0);
const FRAMES = Array.from({ length: 24 }, (_, k) => frame((k >> 3) - 1, (k & 4) > 0, (k & 2) > 0, (k & 1) > 0));
const compareKeys = (p, q) => {
  for (let j = 0; j < Math.min(p.length, q.length); j++) if (p[j] !== q[j]) return p[j] - q[j];
  return p.length - q.length;
};
export const kind = (run) => run.player.mode.kind;
export const dead = (run) => kind(run) === 'dead' || run.phase.kind === 'dying';
export const decision = (run) => kind(run) === 'grounded' || kind(run) === 'wallSlide';
/** Whether the step from `prev` to `run` picked up a potion: a new one, or a fresh one in place of the active one. */
export const pickedPotion = (prev, run) => run.potion !== null && (prev.potion === null || run.potion.kind !== prev.potion.kind || run.potion.stepsLeft >= prev.potion.stepsLeft);

/**
 * What tells two sick runs in one place apart: the ledges awake, and where the shadow is and will walk, to the tile
 * `every` so many steps of its path. Empty for a healthy run. Two paths that differ by less merge.
 */
export function shadowKey({ sick }, every = 24) {
  if (!sick) return '';
  let key = ':';
  for (let i = 0; i < sick.woken.length; i++) if (sick.woken[i]) key += `${i},`;
  for (let i = 0; i < sick.path.length; i += every) key += `;${Math.round(sick.path[i].x)},${Math.round(sick.path[i].y)}`;
  return key;
}

/** What a ledge woken, or about to be, is worth to the beam in tiles, so it keeps a loop that leads away from the goal to wake one. */
const STIRRED = 15;

/** How many of `ledges`, the dashed ones, the shadow has woken or will where it walks next, judged by its middle every few steps. */
function stirred({ sick }, ledges) {
  if (!sick) return 0;
  const passes = ({ left, right, bottom, top }) => sick.path.some(({ x, y }, i) => i % 4 === 0 && x > left - 0.3 && x < right + 0.3 && y > bottom - 0.75 && y < top - 0.1);
  return ledges.filter(({ index, rect }) => sick.woken[index] || passes(rect)).length;
}

/** Near worlds are cut per band of this many tiles of height. */
const BAND = 4;

/**
 * A step reads the whole world's solids and entities, though it can touch only those beside the body. This returns the
 * world to step a run in: `world` without what is too far above or below the run to change its step, so the step's
 * result is the same to the bit. Every list keeps its order. These stay however far they are:
 * - A crumbler, potion spot or hidden platform that is not at rest, since it changes with the player away.
 * - A lit lantern, since lighting one looks for the highest lit.
 * - The shrines, which are few.
 * - Every hidden platform while a shadow is loose, since the shadow wakes them away from the player.
 */
export function nearWorlds(world, tuning) {
  const { solids, entities } = world;
  // The farthest a step looks is Wisp's fall through the jump buffer, after the step's own move.
  const topSpeed = Math.max(tuning.maxFallSpeed, tuning.jumpVelocity, tuning.wallJumpVelocityY);
  const reach = topSpeed * (tuning.jumpBufferMs / 1000 + 3 / 120);
  const bands = new Map();
  let crumblers;
  let potionSpots;
  let held;
  let lit;
  let loose;
  let awake = '';

  /** What `run` keeps however far it is, as a kind and an index each. */
  function awakeIn(run) {
    const shadowed = run.sick !== undefined && run.sick.path.length > 0;
    if (run.crumblers === crumblers && run.potionSpots === potionSpots && run.held === held && run.lit === lit && shadowed === loose) return awake;
    ({ crumblers, potionSpots, held, lit } = run);
    loose = shadowed;
    awake = loose ? 'shadow,' : '';
    for (let i = 0; i < crumblers.length; i++) if (crumblers[i].kind !== 'standing') awake += `c${i},`;
    for (let i = 0; i < potionSpots.length; i++) if (potionSpots[i].kind !== 'ready') awake += `p${i},`;
    for (let i = 0; i < held.length; i++) if (held[i]) awake += `h${i},`;
    // A gamer run has no lanterns to light.
    if (lit) for (let i = 0; i < lit.length; i++) if (lit[i]) awake += `l${i},`;
    return awake;
  }

  function bandAt(index) {
    const low = index * BAND - reach;
    // The body is under a tile tall.
    const high = (index + 1) * BAND + reach + 1;
    const spans = (bottom, top) => top >= low && bottom <= high;
    const near = {
      rect: ({ rect }) => spans(rect.bottom, rect.top),
      tile: ({ pos }) => spans(pos.y - 1, pos.y + 1),
      // A lantern's reach is four tiles up from its base.
      lantern: ({ base }) => spans(base.y - 1, base.y + 5),
    };
    const cut = {
      ...world,
      solids: solids.filter((s) => spans(s.bottom, s.top)),
      entities: {
        ...entities,
        hazards: entities.hazards.filter(near.rect),
        winds: entities.winds.filter(near.rect),
        seeds: entities.seeds.filter(near.tile),
        sparks: entities.sparks.filter(near.tile),
      },
    };
    return { cut, near, worlds: new Map() };
  }

  function withAwake({ cut, near }, key) {
    const ids = new Set(key.split(','));
    return {
      ...cut,
      entities: {
        ...cut.entities,
        crumblers: entities.crumblers.filter((c) => near.rect(c) || ids.has(`c${c.index}`)),
        potions: entities.potions.filter((p) => near.tile(p) || ids.has(`p${p.index}`)),
        hidden: ids.has('shadow') ? entities.hidden : entities.hidden.filter((h) => near.rect(h) || ids.has(`h${h.index}`)),
        lanterns: entities.lanterns.filter((l) => near.lantern(l) || ids.has(`l${l.index}`)),
      },
    };
  }

  return (run) => {
    // A respawn builds the run anew from the whole world, and `reach` holds only up to the top speed.
    if (run.phase.kind === 'dying' || Math.abs(run.player.vel.y) > topSpeed) return world;
    const index = Math.floor(run.player.pos.y / BAND);
    let band = bands.get(index);
    if (!band) bands.set(index, (band = bandAt(index)));
    const key = awakeIn(run);
    let near = band.worlds.get(key);
    if (!near) band.worlds.set(key, (near = withAwake(band, key)));
    return near;
  };
}

/** `shadowStirs` is needed only in a world with cracked rock. */
export function createSearch({ world, tuning, stepRun, shadowStirs }) {
  const worldNear = nearWorlds(world, tuning);
  const dashed = world.entities.hidden.filter(({ cracked }) => !cracked);
  const cracked = world.entities.hidden.filter((platform) => platform.cracked);
  /** The cracked rock the shadow has broken, or will where it walks next. */
  const breaks = ({ sick }) => (sick ? cracked.filter((rock) => sick.woken[rock.index] || sick.path.some((at) => shadowStirs(at, rock))) : []);
  const step = (run, input) => stepRun(run, input, worldNear(run), tuning);

  function play(run, frames, stopAtDecision) {
    let r = run;
    const used = [];
    for (let i = 0; i < frames.length; i++) {
      r = step(r, frames[i]);
      used.push(frames[i]);
      if (dead(r)) return { run: r, frames: used, dead: true };
      if (stopAtDecision && i > 2 && decision(r)) break;
    }
    return { run: r, frames: used, dead: false };
  }

  /** Whether the run can dash in its next jump. The step after one that ends on a floor or a wall refills the charge. */
  const canDash = (run) => run.powers.dash && (run.dash.charges > 0 || decision(run));

  /** Jumps with a dash `dash` steps into the air toward the second stick direction, when the run has a dash to spend. */
  function* dashes(run) {
    if (!canDash(run)) return;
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

  /**
   * Jumps held past the top into a glide, while the run holds the power. `hold` lets go that many steps in, or never at
   * 260. A low one cuts the jump short and presses again at `glide` to float from under the full height. With Wisp, the
   * first glide lets go ten steps before the air jump, so that press has room to come early, and the jump is held into
   * a second glide. With a dash to spend, the hold goes on after it.
   */
  function* glides(run, useDash) {
    if (!run.powers.glide) return;
    const dirs = [-1, 0, 1];
    const holds = [100, 160, 260];
    if (kind(run) === 'grounded') {
      const leads = [[], ...[-1, 1].flatMap((d) => [6, 14, 30].map((runUp) => Array(runUp).fill(frame(d, false, false))))];
      for (const pre of leads) for (const a of dirs) {
        for (const h of holds) {
          yield { pre, hold: h, air: [a] };
          for (const b of dirs) if (b !== a) yield { pre, hold: h, air: [a, 14, b] };
        }
        for (const h of [1, 8]) for (const glide of [12, 24]) yield { pre, hold: h, air: [a], glide };
      }
      if (run.potion?.kind === 'wisp') for (const a of dirs) for (const again of [50, 80, 110, 140]) yield { pre: [], hold: again - 10, air: [a], again, float: true };
      if (useDash && canDash(run)) for (const d of [-1, 1]) for (const at of [14, 34]) yield { pre: [], hold: 260, air: [d, at, d], dash: at };
      // Out through a sleeping ledge and back, for the shadow to wake it.
      if (run.sick && useDash && canDash(run)) for (const d of [-1, 1]) for (const runUp of [0, 6]) for (const at of [40, 55, 70, 90]) for (const h of [at, 260]) yield { pre: Array(runUp).fill(frame(d, false, false)), hold: h, air: [d, at, -d], dash: at };
    } else {
      for (const h of holds) for (const a of dirs) yield { pre: [], hold: h, air: [a] };
    }
  }

  function* macros(run, useDash) {
    yield* plainMacros(run, useDash);
    yield* glides(run, useDash);
  }

  function* plainMacros(run, useDash) {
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
   * The frames macro `m` can play from a run whose step before played `prev`, as keys into FRAMES: a jump still held
   * from that step is let go for a step before the macro presses it again. The macro's air starts at `air`, and it
   * stops before the end when it lands, dies or leaves the state it started in.
   */
  function script(m, prev) {
    const letGo = prev.jumpHeld && m.hold > 0 && m.pre.length === 0 ? [frame(prev.move, false, false)] : [];
    const pre = [...letGo, ...m.pre];
    const keys = new Uint8Array(pre.length + 260);
    pre.forEach((f, j) => { keys[j] = frameKey(f.move, f.jumpHeld, f.jumpPressed, f.dashPressed); });
    const [a, s, b] = m.air;
    const n = Math.max(m.hold, 1);
    for (let i = 0; i < 260; i++) {
      const again = m.again !== undefined && i >= m.again && (m.float || i < m.again + 30);
      const glide = m.glide !== undefined && i >= m.glide;
      // The hold lets go the step before Wisp's press, as a key must.
      const jump = (m.hold > 0 && i < (m.again === undefined ? n : Math.min(n, m.again - 1))) || again || glide;
      keys[pre.length + i] = frameKey(m.walk ?? (s !== undefined && i >= s ? b : a), jump, (m.hold > 0 && i === 0) || i === m.again || i === m.glide, i === m.dash);
    }
    return { keys, air: pre.length };
  }

  /**
   * Each macro's end state from `run`, or null, in the order of `ms`. The macros play in the order of their frames, so
   * each steps only past where its frames part from the last one's: many share a run-up, a hold or a first stretch of
   * air, and the sim is deterministic. Only the runs along the last macro are kept.
   */
  function expandAll(run, ms, potions = true, prev = IDLE) {
    const scripts = ms.map((m) => script(m, prev));
    const order = ms.map((_, i) => i).sort((i, j) => compareKeys(scripts[i].keys, scripts[j].keys));
    const path = { keys: null, runs: [run] };
    const out = [];
    for (const i of order) out[i] = expand(path, ms[i], scripts[i], potions);
    return out;
  }

  function expand(path, m, { keys, air }, potions) {
    const run = path.runs[0];
    let r = run;
    const frames = [];
    for (let j = 0; j < keys.length; j++) {
      const before = r;
      if (j + 1 < path.runs.length && path.keys[j] === keys[j]) r = path.runs[j + 1];
      else {
        path.runs.length = j + 1;
        path.keys = keys;
        path.runs.push((r = step(r, FRAMES[keys[j]])));
      }
      frames.push(FRAMES[keys[j]]);
      if (dead(r) || (!potions && pickedPotion(before, r))) return null;
      if (j < air) {
        if (kind(r) !== kind(run) && m.walk === undefined) return null;
      } else if (j - air > 2 && decision(r)) break;
    }
    if (!decision(r)) return null;
    return { run: r, frames };
  }

  // A path that brushed cracked rock and one that just missed it round to the same tiles.
  const keyOf = (run, broken) => `${kind(run)}:${Math.round(run.player.pos.x * 8)}:${Math.round(run.player.pos.y * 8)}:${run.player.mode.side ?? ''}${shadowKey(run)}${broken.map(({ index }) => `x${index}`).join('')}`;
  const holdsTile = ([x, y]) => ({ rect }) => x >= rect.left && x < rect.right && y >= rect.bottom && y < rect.top;
  const atGoal = (run, goal) => (!goal.gone || breaks(run).some(holdsTile(goal.gone))) && onGoal(run, goal);
  const onGoal = (run, goal) => goal.seeds !== undefined ? run.taken.filter(Boolean).length >= goal.seeds && decision(run) : kind(run) === 'grounded' && run.player.pos.y === goal.y && run.player.pos.x >= goal.x[0] && run.player.pos.x <= goal.x[1];

  /**
   * Beam search over macros, one macro per layer, keeping the `beam` nodes nearest the goal. Returns up to `keep` of the
   * hits in the first layer that has one (or the next), shortest first; the shortest is not the shortest route, since
   * pruning can drop it. `prev` is the frame played the step before `run`. A goal with `gone: [x, y]` also needs the
   * cracked rock at that tile broken, or sure to break where the shadow walks next. Whether breaking rock opens the way
   * or costs a footing is not known until the goal, so in a world with cracked rock half the beam is for runs that
   * break it and half is blind to it.
   */
  function solve(run, goal, { depth = 10, beam = 80, dash = false, keep = 1, potions = true, prev = IDLE } = {}) {
    const score = (r) => away(r) - STIRRED * stirred(r, dashed);
    const away = (r) => goal.seeds !== undefined
      ? Math.abs(goal.at[1] - r.player.pos.y) * 3 + Math.abs(goal.at[0] - r.player.pos.x)
      : Math.abs(goal.y - r.player.pos.y) * 3 + Math.max(0, goal.x[0] - r.player.pos.x, r.player.pos.x - goal.x[1]);
    let layer = [{ run, frames: [] }];
    const seen = new Map([[keyOf(run, breaks(run)), 0]]);
    const hits = [];
    for (let d = 0; d < depth && layer.length; d++) {
      const next = [];
      for (const node of layer) {
        for (const got of expandAll(node.run, [...macros(node.run, dash)], potions, node.frames.at(-1) ?? prev)) {
          if (!got) continue;
          const frames = node.frames.concat(got.frames);
          if (hits.length >= keep && frames.length >= hits[keep - 1].frames.length) continue;
          if (atGoal(got.run, goal)) {
            hits.push({ run: got.run, frames });
            hits.sort((a, b) => a.frames.length - b.frames.length);
            hits.length = Math.min(hits.length, keep);
            continue;
          }
          const broken = breaks(got.run);
          const key = keyOf(got.run, broken);
          if ((seen.get(key) ?? Infinity) <= frames.length) continue;
          seen.set(key, frames.length);
          next.push({ run: got.run, frames, score: score(got.run), broken: broken.length });
        }
      }
      next.sort((p, q) => p.score - q.score || p.frames.length - q.frames.length);
      layer = next.slice(0, cracked.length ? Math.ceil(beam / 2) : beam);
      if (cracked.length) layer.push(...next.slice(layer.length).sort((p, q) => p.score - STIRRED * p.broken - (q.score - STIRRED * q.broken)).slice(0, beam - layer.length));
      if (hits.length && d >= 1) break;
    }
    return hits;
  }

  return { play, solve };
}
