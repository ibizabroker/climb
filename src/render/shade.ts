import { Group, Vector3, type Object3D } from 'three';
import type { Pose } from '../rig/pose';
import type { Side, Vec2 } from '../sim/types';
import { rgb } from './glsl';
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
