import { BufferGeometry, Float32BufferAttribute, Mesh, MeshBasicMaterial, PlaneGeometry, type Scene } from 'three';
import type { Body, Player, Rect } from '../sim/types';
import type { World } from '../sim/world';

const SOLID_COLOR = 0x5a5a66;
const PLAYER_COLOR = 0xffffff;
const PLAYER_Z = 0.01;

export interface Greybox {
  /** Draws the player between the last two simulation steps, at `alpha` from 0 to 1. */
  draw: (previous: Player, current: Player, alpha: number) => void;
}

/** Every solid in one geometry, so the whole level is one draw call. */
function mergedSolids(solids: readonly Rect[]): BufferGeometry {
  const positions: number[] = [];
  for (const { left, bottom, right, top } of solids) {
    positions.push(left, bottom, 0, right, bottom, 0, right, top, 0);
    positions.push(left, bottom, 0, right, top, 0, left, top, 0);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  return geometry;
}

export function createGreybox(scene: Scene, world: World, body: Body): Greybox {
  scene.add(new Mesh(mergedSolids(world.solids), new MeshBasicMaterial({ color: SOLID_COLOR })));

  const player = new Mesh(
    new PlaneGeometry(body.halfWidth * 2, body.height),
    new MeshBasicMaterial({ color: PLAYER_COLOR }),
  );
  scene.add(player);

  return {
    draw(previous, current, alpha) {
      const x = previous.pos.x + (current.pos.x - previous.pos.x) * alpha;
      const y = previous.pos.y + (current.pos.y - previous.pos.y) * alpha;
      player.position.set(x, y + body.height / 2, PLAYER_Z);
    },
  };
}
