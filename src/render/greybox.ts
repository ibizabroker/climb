import { BufferGeometry, Float32BufferAttribute, Mesh, MeshBasicMaterial, type Scene } from 'three';
import type { Rect } from '../sim/types';

const SOLID_COLOR = 0x5a5a66;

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

export function addGreybox(scene: Scene, solids: readonly Rect[]): void {
  scene.add(new Mesh(mergedSolids(solids), new MeshBasicMaterial({ color: SOLID_COLOR })));
}
