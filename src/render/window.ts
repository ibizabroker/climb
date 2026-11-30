import { PerspectiveCamera, type Mesh } from 'three';

/** Tiles of slack past the screen's edge, so a quad is never dropped while any of it could show. */
const SLACK = 2;

/** The bottom and top, in tiles, of each quad of a mesh built from six non-indexed vertices per quad. */
export type QuadSpans = readonly (readonly [number, number])[];

/**
 * Submits only the quads that can reach the screen. A layer's quads sit at one depth `z`, so the camera sees one
 * range of heights there. The draw range covers the first quad to the last that overlaps it, in buffer order, so
 * quads that overlap on screen keep their order and a layer costs what the screen shows, not what the level holds.
 */
export function windowQuads(mesh: Mesh, z: number, spans: QuadSpans): void {
  mesh.onBeforeRender = (_renderer, _scene, camera) => {
    if (!(camera instanceof PerspectiveCamera)) return;
    const reach = (camera.position.z - z) * Math.tan((camera.fov * Math.PI) / 360) + SLACK;
    const low = camera.position.y - reach;
    const high = camera.position.y + reach;
    let first = spans.length;
    let last = -1;
    for (const [i, [bottom, top]] of spans.entries()) {
      if (top < low || bottom > high) continue;
      if (i < first) first = i;
      last = i;
    }
    mesh.geometry.setDrawRange(first * 6, Math.max(0, last - first + 1) * 6);
  };
}
