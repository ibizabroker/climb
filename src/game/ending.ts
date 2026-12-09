import type { Pose } from '../rig/pose';
import type { Sickness } from '../sim/run-types';
import { STEP_HZ, type Player, type Side, type Vec2 } from '../sim/types';

/** Each beat of the ending, in seconds from the touch of the crown. */
export const BEAT = {
  /** The crown lifts for Umbo, then drops: it will not have him sick. */
  lift: 0.25,
  drop: 0.75,
  /** He turns round, and the shadow comes up the way he came. */
  turn: 1.2,
  climb: 1.4,
  walk: 3,
  /** A step apart, and they wait. */
  wait: 5.3,
  embrace: 5.9,
  dark: 6.35,
  heal: 6.95,
  /** The crown rises round him and settles on his cap. */
  rise: 7.9,
  crowned: 9.1,
  split: 9.5,
  pullBack: 11,
  pour: 13,
  fall: 14.4,
  land: 18.6,
  sprout: 18.8,
  wake: 19.35,
  card: 20.2,
} as const;

/** Whole steps the shadow's climb onto the ledge may take. */
const CLIMB_STEPS = Math.round((BEAT.walk - 0.3 - BEAT.climb) * STEP_HZ);
/** How fast a shadow that ends its way in the air comes down, in tiles a step. */
const DROP = 0.15;
/** How far from the crown it comes down then, in tiles, so it lands beside Umbo and has a step to walk. */
const BESIDE = 1.7;

export interface TrailStep {
  readonly pos: Vec2;
  readonly pose: Pose;
  readonly grounded: boolean;
}

/** How the shadow comes to the crown: the steps that bring it onto the ledge, and where it then stands. */
export interface Entrance {
  readonly climb: readonly TrailStep[];
  readonly stand: number;
}

export interface Trail {
  readonly step: (before: Player, player: Player, pose: Pose) => void;
  readonly reset: () => void;
  readonly entrance: (sick: Sickness | undefined) => Entrance;
}

/** Remembers how Umbo came onto the crown's ledge, so the shadow can come the same way. */
export function createTrail(crown: Vec2): Trail {
  let steps: TrailStep[] = [];
  const onLedge = ({ pos, grounded }: TrailStep) => grounded && pos.y === crown.y;

  return {
    step(before, player, pose) {
      const grounded = player.mode.kind === 'grounded';
      // The shadow's own path grows by the same rule, so its last steps and these are the same steps.
      if (grounded && player.pos.x === before.pos.x && player.pos.y === before.pos.y) return;
      steps.push({ pos: player.pos, pose, grounded });
      if (steps.length > 2 * CLIMB_STEPS) steps = steps.slice(-CLIMB_STEPS);
    },
    reset() {
      steps = [];
    },
    entrance(sick) {
      const came = steps.slice(-(sick?.path.length ?? 1));
      const landing = came.findIndex(onLedge);
      if (landing >= 0) return { climb: came.slice(0, landing), stand: came[landing]!.pos.x };
      // Umbo touched the crown from the air, so the shadow leaves his way just short of it and drops to the ledge.
      const beside = came.findIndex(({ pos }) => pos.y >= crown.y && Math.abs(pos.x - crown.x) < BESIDE);
      const climb = beside < 0 ? came : came.slice(0, beside + 1);
      const last = climb.at(-1);
      if (!last) return { climb, stand: crown.x - BESIDE };
      for (let y = last.pos.y - DROP; y > crown.y; y -= DROP) climb.push({ ...last, pos: { x: last.pos.x, y } });
      return { climb, stand: last.pos.x };
    },
  };
}

/** The side of the crown a thing at `x` is on. */
export const sideOf = (crown: Vec2, x: number): Side => (x < crown.x ? -1 : 1);
