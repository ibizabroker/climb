import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Mesh, type Object3D } from 'three';
import { UMBO } from '../art/umbo/spec';
import type { Pose } from '../rig/pose';
import { apply, partTransforms, type PartId } from '../rig/transforms';
import { ATLAS_SIZE, atlasSvg, packAtlas, rasteriseAtlas, type UmboPalette } from './umbo-atlas';
import { createUmboMaterial } from './umbo-material';

/** Parts that add their light to what is behind them. */
const ADDITIVE: ReadonlySet<PartId> = new Set(['halo', 'core_glow']);
/** Parts that glow. A bloom pass draws only these by setting the `emissiveOnly` uniform to 1. */
export const EMISSIVE: ReadonlySet<PartId> = new Set([
  'halo',
  'core_glow',
  'core',
  'cap_spots',
  'tassel_back',
  'tassel_front',
]);

const drawings = import.meta.glob<string>('../art/umbo/parts/*.svg', {
  query: '?raw',
  import: 'default',
  eager: true,
});

function drawingsById(): Record<PartId, string> {
  const byId: Partial<Record<PartId, string>> = {};
  for (const { id } of UMBO.parts) {
    const svg = drawings[`../art/umbo/parts/${id}.svg`];
    if (svg === undefined) throw new Error(`missing drawing for Umbo part ${id}`);
    byId[id] = svg;
  }
  return byId as Record<PartId, string>;
}

const CORNERS = [[0, 1], [2, 1], [2, 3], [0, 3]] as const;

export interface Umbo {
  readonly object: Object3D;
  /** Poses the parts. The object's own position is the feet, in tiles. */
  readonly setPose: (pose: Pose) => void;
  /** Settles once Umbo is drawable, and rejects if the atlas could not be rasterised. Umbo stays hidden then. */
  readonly ready: Promise<void>;
  /** Draws only the parts that glow, for the bloom pass. */
  readonly setEmissiveOnly: (on: boolean) => void;
}

/** Every part as one quad of one mesh, in draw order, so Umbo costs a single draw call. */
export function createUmbo(palette: UmboPalette): Umbo {
  const layout = packAtlas();
  const count = UMBO.parts.length;
  const positions = new BufferAttribute(new Float32Array(count * 12), 3).setUsage(DynamicDrawUsage);
  const uvs = new Float32Array(count * 8);
  const light = new Float32Array(count * 8);
  const indices: number[] = [];

  UMBO.parts.forEach(({ id }, part) => {
    const cell = layout[id];
    const u = [cell.x / ATLAS_SIZE, (cell.x + cell.width) / ATLAS_SIZE];
    const v = [1 - cell.y / ATLAS_SIZE, 1 - (cell.y + cell.height) / ATLAS_SIZE];
    [u[0], v[0], u[1], v[0], u[1], v[1], u[0], v[1]].forEach((value, i) => {
      uvs[part * 8 + i] = value ?? 0;
    });
    for (let corner = 0; corner < 4; corner++) {
      light[part * 8 + corner * 2] = ADDITIVE.has(id) ? 1 : 0;
      light[part * 8 + corner * 2 + 1] = EMISSIVE.has(id) ? 1 : 0;
    }
    const first = part * 4;
    indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
  });

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', positions);
  geometry.setAttribute('uv', new BufferAttribute(uvs, 2));
  geometry.setAttribute('light', new BufferAttribute(light, 2));
  geometry.setIndex(indices);

  const { material, setAtlas } = createUmboMaterial();
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.visible = false;

  const ready = rasteriseAtlas(atlasSvg(drawingsById(), layout, palette)).then((texture) => {
    setAtlas(texture);
    mesh.visible = true;
  });

  return {
    object: mesh,
    ready,
    setEmissiveOnly(on) {
      const uniform = material.uniforms.emissiveOnly;
      if (uniform) uniform.value = on ? 1 : 0;
    },
    setPose(pose) {
      const maps = partTransforms(pose);
      const toTilesX = pose.facing / UMBO.unitsPerTile;
      const toTilesY = -1 / UMBO.unitsPerTile;
      UMBO.parts.forEach(({ id, bounds }, part) => {
        CORNERS.forEach(([ix, iy], corner) => {
          const [x, y] = apply(maps[id], bounds[ix], bounds[iy]);
          positions.setXYZ(part * 4 + corner, x * toTilesX, y * toTilesY, 0);
        });
      });
      positions.needsUpdate = true;
    },
  };
}
