import { BufferGeometry, LineBasicMaterial, LineLoop, Vector3, type Scene } from 'three';
import type { Pose } from '../rig/pose';
import type { Body, Player } from '../sim/types';
import { createUmbo, type Umbo } from './umbo';
import type { UmboPalette } from './umbo-atlas';
import { LOOKS, type UmboLook } from './umbo-look';

/** A colour nothing else draws, so a screenshot can find the outline. */
export const COLLISION_BOX_COLOR = 0xff00ff;
const UMBO_Z = 0.01;
const OUTLINE_Z = 0.02;

export interface PlayerView {
  /** Draws the player between the last two simulation steps, at `alpha` from 0 to 1, in the latest pose. */
  readonly draw: (previous: Player, current: Player, alpha: number, pose: Pose) => void;
  readonly showCollisionBox: (visible: boolean) => void;
  readonly umbo: Umbo;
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
    new LineBasicMaterial({ color: COLLISION_BOX_COLOR, transparent: true, depthTest: false }),
  );
  outline.visible = false;
  // Draws after Umbo's light and bloom, so its colour stays exact.
  outline.renderOrder = 100;
  return outline;
}

/** Draws Umbo in `palette`. If Umbo cannot be drawn, logs why and draws the collision box in its place. */
export function createPlayerView(scene: Scene, body: Body, palette: UmboPalette, look: UmboLook = LOOKS.cap): PlayerView {
  const umbo = createUmbo(palette, look);
  const outline = collisionBox(body);
  umbo.object.name = 'umbo';
  outline.name = 'collision-box';
  scene.add(umbo.object, outline);
  let umboFailed = false;
  umbo.ready.catch((error: unknown) => {
    console.error('climb: Umbo could not be drawn, showing the collision box instead', error);
    umboFailed = true;
    outline.visible = true;
  });

  return {
    umbo,
    draw(previous, current, alpha, pose) {
      const x = previous.pos.x + (current.pos.x - previous.pos.x) * alpha;
      const y = previous.pos.y + (current.pos.y - previous.pos.y) * alpha;
      umbo.object.position.set(x, y, UMBO_Z);
      outline.position.set(x, y, OUTLINE_Z);
      umbo.setPose(pose);
    },
    showCollisionBox(visible) {
      outline.visible = visible || umboFailed;
    },
  };
}
