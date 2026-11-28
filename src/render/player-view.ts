import { BufferGeometry, LineBasicMaterial, LineLoop, Vector3, type Scene } from 'three';
import type { Pose } from '../rig/pose';
import type { Body, Player } from '../sim/types';
import type { GlowSource } from './bloom';
import { createUmbo } from './umbo';
import type { UmboPalette } from './umbo-atlas';

/** A colour nothing else draws, so a screenshot can find the outline. */
export const COLLISION_BOX_COLOR = 0xff00ff;
const UMBO_Z = 0.01;
const OUTLINE_Z = 0.02;

export interface PlayerView {
  /** Draws the player between the last two simulation steps, at `alpha` from 0 to 1, in the latest pose. */
  readonly draw: (previous: Player, current: Player, alpha: number, pose: Pose) => void;
  readonly showCollisionBox: (visible: boolean) => void;
  /** Umbo's drawn position, the feet, in tiles. */
  readonly feet: () => { readonly x: number; readonly y: number };
  readonly glow: GlowSource;
}

function collisionBox({ halfWidth, height }: Body): LineLoop {
  const corners = [
    new Vector3(-halfWidth, 0, 0),
    new Vector3(halfWidth, 0, 0),
    new Vector3(halfWidth, height, 0),
    new Vector3(-halfWidth, height, 0),
  ];
  const outline = new LineLoop(
    new BufferGeometry().setFromPoints(corners),
    new LineBasicMaterial({ color: COLLISION_BOX_COLOR }),
  );
  outline.visible = false;
  return outline;
}

/** Draws Umbo in `palette`. If Umbo cannot be drawn, logs why and draws the collision box in its place. */
export function createPlayerView(scene: Scene, body: Body, palette: UmboPalette): PlayerView {
  const umbo = createUmbo(palette);
  const outline = collisionBox(body);
  scene.add(umbo.object, outline);
  let umboFailed = false;
  umbo.ready.catch((error: unknown) => {
    console.error('climb: Umbo could not be drawn, showing the collision box instead', error);
    umboFailed = true;
    outline.visible = true;
  });

  return {
    draw(previous, current, alpha, pose) {
      const x = previous.pos.x + (current.pos.x - previous.pos.x) * alpha;
      const y = previous.pos.y + (current.pos.y - previous.pos.y) * alpha;
      umbo.object.position.set(x, y, UMBO_Z);
      outline.position.set(x, y, OUTLINE_Z);
      umbo.setPose(pose);
    },
    feet: () => umbo.object.position,
    glow: umbo,
    showCollisionBox(visible) {
      outline.visible = visible || umboFailed;
    },
  };
}
