import { describe, expect, it } from 'vitest';
import { POTION_KINDS, type PotionKind, type Seed } from '../level/entities';
import { loadWorld } from '../level/worlds';
import { D_ROOTS } from '../level/biome-1/d-roots';
import { startRun, type RunState } from '../sim/run-types';
import { stepRun } from '../sim/run';
import { DEFAULT_TUNING } from '../sim/tuning';
import type { InputFrame, Player, Vec2 } from '../sim/types';

const world = loadWorld('biome-1');
const entry = world.entities.lanterns.find((l) => l.id === `${D_ROOTS.id}:0`)!;

const standing = (x: number, y: number): Player => ({ pos: { x, y }, vel: { x: 0, y: 0 }, mode: { kind: 'grounded' } });
const falling = (x: number, y: number): Player => ({
  pos: { x, y },
  vel: { x: 0, y: 0 },
  mode: { kind: 'airborne', origin: { via: 'drop' }, steps: 0, bufferedJump: null, fallFrom: y },
});

/**
 * Each seed, the potion its route is built for, where any player can be near it, the way in the search heads for, and
 * the rows it keeps to. `last` is the route's last foothold, which only that potion offers.
 */
const GATES: readonly {
  seed: string;
  potion: PotionKind;
  from: readonly Player[];
  last: readonly Player[];
  via: Vec2;
  rows: readonly [number, number];
}[] = [
  {
    seed: 'd-roots:0',
    potion: 'ember',
    from: [standing(7, 447), standing(9.5, 447), standing(14, 447), standing(10, 417), standing(15.5, 414), falling(11.5, 446)],
    last: [falling(11.5, 446)],
    via: { x: 11.5, y: 437 },
    rows: [412, 452],
  },
  {
    seed: 'd-roots:1',
    potion: 'wisp',
    from: [standing(8, 484), standing(3, 487), standing(9, 490), standing(13.5, 487), standing(15.5, 490)],
    last: [standing(9, 490)],
    via: { x: 8.5, y: 495 },
    rows: [480, 503],
  },
  {
    seed: 'd-roots:2',
    potion: 'lumen',
    from: [standing(1.5, 517), standing(6.5, 520), standing(12, 523)],
    last: [standing(2.5, 529)],
    via: { x: 7.5, y: 534 },
    rows: [516.5, 538],
  },
];

type Gate = (typeof GATES)[number];

/** States each search may visit: three times what the hardest route below needs, the Ember door's 960. */
const BUDGET = 3000;

/** One move holds its input for 1/15 s. */
const MOVE_STEPS = 8;
const MOVES = [1, -1, 0].flatMap((move) =>
  [false, true].flatMap((jump) => [false, true].map((dash) => ({ move: move as -1 | 0 | 1, jump, dash }))),
);

interface Node {
  readonly run: RunState;
  readonly jumpHeld: boolean;
  readonly steps: number;
  readonly cost: number;
}

/** A binary min-heap on `cost`. */
class Heap {
  private readonly nodes: Node[] = [];

  get size(): number {
    return this.nodes.length;
  }

  push(node: Node): void {
    const { nodes } = this;
    nodes.push(node);
    for (let i = nodes.length - 1; i > 0; ) {
      const parent = (i - 1) >> 1;
      if (nodes[parent]!.cost <= nodes[i]!.cost) break;
      [nodes[parent], nodes[i]] = [nodes[i]!, nodes[parent]!];
      i = parent;
    }
  }

  pop(): Node {
    const { nodes } = this;
    const top = nodes[0]!;
    const last = nodes.pop()!;
    if (nodes.length === 0) return top;
    nodes[0] = last;
    for (let i = 0; ; ) {
      const l = 2 * i + 1;
      let min = i;
      if (l < nodes.length && nodes[l]!.cost < nodes[min]!.cost) min = l;
      if (l + 1 < nodes.length && nodes[l + 1]!.cost < nodes[min]!.cost) min = l + 1;
      if (min === i) return top;
      [nodes[min], nodes[i]] = [nodes[i]!, nodes[min]!];
      i = min;
    }
  }
}

/** States that differ only below this grain count as one: half a tile, coarse speeds, and an eighth of a second of crumbling. */
function grain(node: Node): string {
  const { player, dash, potion, crumblers, held } = node.run;
  const { pos, vel, mode } = player;
  return [
    Math.round(pos.x * 2), Math.round(pos.y * 2), Math.round(vel.x / 6), Math.round(vel.y / 8), mode.kind,
    mode.kind === 'airborne' ? mode.origin.via : '', mode.kind === 'dash' ? mode.steps : '', node.jumpHeld, dash.charges,
    potion?.kind, crumblers.map((c) => (c.kind === 'standing' ? 's' : c.kind[0]! + Math.floor(c.steps / 15))).join(), held.join(),
  ].join('|');
}

/**
 * Best-first search toward the seed over every move from the ledges, with the potion lasting forever, so it can
 * only find more than a player could. A path that takes the seed's own potion on the way is cut. It stops when the
 * seed is taken or after `BUDGET` states.
 */
function reachesSeed(
  seed: Seed,
  own: PotionKind,
  potion: PotionKind | null,
  from: readonly Player[],
  { via, rows: [low, high] }: Gate,
): boolean {
  const near = { ...world, solids: world.solids.filter((r) => r.top > low - 4 && r.bottom < high + 4) };
  const base = startRun(world, { mode: 'normal', checkpoint: entry.index, powers: { dash: true, glide: false }, taken: [] });
  const lasting = potion && { kind: potion, stepsLeft: 600 };
  const apart = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.y - b.y);
  const distance = ({ player: { pos } }: RunState) =>
    14 * (apart(pos, seed.pos) <= apart(via, seed.pos) ? apart(pos, seed.pos) : apart(pos, via) + apart(via, seed.pos));
  const open = new Heap();
  for (const player of from) {
    const run = { ...base, potion: lasting, player };
    open.push({ run, jumpHeld: false, steps: 0, cost: distance(run) });
  }
  const seen = new Set<string>();
  while (open.size > 0 && seen.size < BUDGET) {
    const node = open.pop();
    const key = grain(node);
    if (seen.has(key)) continue;
    seen.add(key);
    for (const { move, jump, dash } of MOVES) {
      if (dash && (node.run.dash.charges === 0 || node.run.dash.cooldown > 0)) continue;
      let { run, jumpHeld } = node;
      let alive = true;
      for (let i = 0; i < MOVE_STEPS && alive; i++) {
        const frame: InputFrame = { move, jumpHeld: jump, jumpPressed: jump && !jumpHeld, dashHeld: dash && i === 0, dashPressed: dash && i === 0 };
        run = stepRun(run.potion && lasting ? { ...run, potion: lasting } : run, frame, near, DEFAULT_TUNING);
        jumpHeld = jump;
        if (run.taken[seed.index]) return true;
        const { pos, mode } = run.player;
        alive = mode.kind !== 'dead' && pos.y >= low && pos.y <= high && (potion === own || run.potion?.kind !== own);
      }
      if (alive) open.push({ run, jumpHeld, steps: node.steps + MOVE_STEPS, cost: node.steps + MOVE_STEPS + distance(run) });
    }
  }
  return false;
}

const SECOND_KEYS: readonly string[] = ['d-roots:0 wisp'];
/** No potion lasts past 10 seconds, so none is carried this far; spots farther from a seed can't reach it. */
const CARRY_TILES = 90;
const onOfferNear = (seed: Seed): readonly PotionKind[] =>
  POTION_KINDS.filter((kind) =>
    world.entities.potions.some((spot) => spot.kind === kind && Math.abs(spot.pos.y - seed.pos.y) <= CARRY_TILES),
  );

describe.each(GATES)('the seed $seed', (gate) => {
  const { seed: id, potion } = gate;
  const seed = world.entities.seeds.find((s) => s.id === id)!;

  it(`is reached with ${potion} from the route's last foothold`, () => {
    expect(reachesSeed(seed, potion, potion, gate.last, gate)).toBe(true);
  });

  for (const other of [null, ...onOfferNear(seed).filter((kind) => kind !== potion)]) {
    const opens = SECOND_KEYS.includes(`${id} ${other}`);
    it(`is ${opens ? 'also' : 'not'} reached with ${other ?? 'no potion'}`, () => {
      expect(reachesSeed(seed, potion, other, gate.from, gate)).toBe(opens);
    });
  }
});
