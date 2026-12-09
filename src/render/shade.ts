import { Group, Vector3, type Object3D } from 'three';
import { ease } from '../game/scene';
import type { Pose } from '../rig/pose';
import type { RunState } from '../sim/run-types';
import type { Side, Vec2 } from '../sim/types';
import { rgb } from './glsl';
import { COLUMN_WIDTH } from './layout';
import { HALO, quad, SHADOW_PALETTE, SICK_RED } from './shadow';
import { createUmbo } from './umbo';
import type { UmboLook } from './umbo-look';

/** Umbo's drawn height, in tiles. */
const TALL = 0.98;
/** How thick the shadow is along the ground, as a share of its width. */
const FLAT = 0.3;
const RED = rgb(SICK_RED);

export interface ShadeView {
  readonly at: Vec2;
  readonly pose: Pose;
  readonly opacity: number;
  /** The red round it, 0 to 1. */
  readonly glow: number;
  /** In front of Umbo, or behind him. */
  readonly front?: boolean;
  /** Along the ground from the feet: `down` is 0 upright to 1 flat, toward `side`, `length` tiles long when flat. */
  readonly lying?: { readonly down: number; readonly side: Side; readonly length: number };
}

/** The black Umbo as an actor, for scenes. The one that hunts is drawn by `createShadow`. */
export interface Shade {
  readonly object: Object3D;
  /** The body alone, without the red round it. */
  readonly body: Object3D;
  readonly draw: (view: ShadeView | null) => void;
}

export function createShade(look: UmboLook): Shade {
  const umbo = createUmbo(SHADOW_PALETTE, { ...look, rim: 0 });
  umbo.ready.catch((error: unknown) => console.error('climb: the shadow could not be drawn', error));
  umbo.object.name = 'body';
  const color = { value: new Vector3() };
  const halo = quad('halo', 3.2, 3.2, HALO, { color });
  // Umbo's mesh shows itself once its atlas is ready, so the group is what hides.
  const object = new Group();
  object.name = 'shade';
  object.visible = false;
  object.add(halo, umbo.object);
  return {
    object,
    body: umbo.object,
    draw(view) {
      object.visible = view !== null && view.opacity > 0;
      if (!view) return;
      const { at, pose, opacity, glow, front, lying } = view;
      const down = lying?.down ?? 0;
      const long = 1 + ((lying?.length ?? TALL) / TALL - 1) * down;
      const turn = (-(lying?.side ?? 1) * down * Math.PI) / 2;
      umbo.object.position.set(at.x, at.y, front ? 0.012 : 0.009);
      umbo.object.rotation.z = turn;
      umbo.object.scale.set(1 + (FLAT - 1) * down, long, 1);
      umbo.setPose(pose);
      umbo.setOpacity(opacity);
      halo.position.set(at.x - Math.sin(turn) * 0.6 * long, at.y + Math.cos(turn) * 0.6 * long, 0.008);
      color.value.copy(RED).multiplyScalar(opacity * glow);
    },
  };
}

const EYE_OPENS = 1.1;
const RISE_SECONDS = 0.25;
const ARRIVED_LENGTH = 1.9;

/**
 * At the bottom of a sick world the shadow lies at Umbo's feet, where his first move will leave it, and then gets up
 * into `hunter`, the one the sim has put there. Call `frame` after the hunter's own.
 */
export function createArrival(shade: Shade, spawn: Vec2, hunter?: Object3D) {
  const side: Side = spawn.x < COLUMN_WIDTH / 2 ? -1 : 1;
  let lay: { readonly at: Vec2; readonly pose: Pose; readonly since: number } | null = null;
  let leftAt = 0;
  return {
    frame({ sick, player }: RunState, pose: Pose, now: number) {
      const waits = sick?.path.length === 0 && player.mode.kind === 'grounded' && player.pos.x === spawn.x && player.pos.y === spawn.y;
      if (waits) {
        lay = { at: player.pos, pose, since: lay && leftAt === 0 ? lay.since : now };
        leftAt = 0;
      } else if (lay && leftAt === 0) leftAt = now;
      if (!lay || (!waits && (now - leftAt > RISE_SECONDS || !sick?.path.length))) {
        lay = null;
        leftAt = 0;
        return shade.draw(null);
      }
      if (!waits && hunter) hunter.visible = false;
      const awake = ease(lay.since + EYE_OPENS, lay.since + EYE_OPENS + 0.2, now);
      const down = waits ? 1 : 1 - ease(leftAt, leftAt + RISE_SECONDS, now);
      const open = lay.pose.eye.open * (waits ? awake : 1);
      shade.draw({ at: lay.at, pose: { ...lay.pose, eye: { ...lay.pose.eye, open } }, opacity: 1, glow: 0.5 * awake, lying: { down, side, length: ARRIVED_LENGTH } });
    },
  };
}
