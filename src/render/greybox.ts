import { Mesh, MeshBasicMaterial, PlaneGeometry, type Scene } from 'three';
import type { Body, Player } from '../sim/types';
import type { World } from '../sim/world';

const SOLID_COLOR = 0x5a5a66;
const PLAYER_COLOR = 0xffffff;
const PLAYER_Z = 0.01;

export interface Greybox {
  /** Draws the player between the last two simulation steps, at `alpha` from 0 to 1. */
  draw: (previous: Player, current: Player, alpha: number) => void;
}

export function createGreybox(scene: Scene, world: World, body: Body): Greybox {
  const solidMaterial = new MeshBasicMaterial({ color: SOLID_COLOR });
  for (const solid of world.solids) {
    const width = solid.right - solid.left;
    const height = solid.top - solid.bottom;
    const mesh = new Mesh(new PlaneGeometry(width, height), solidMaterial);
    mesh.position.set(solid.left + width / 2, solid.bottom + height / 2, 0);
    scene.add(mesh);
  }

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
