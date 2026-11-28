import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Mesh,
  ShaderMaterial,
  type Object3D,
  type Texture,
} from 'three';
import { UMBO } from '../art/umbo/spec';
import type { Pose } from '../rig/pose';
import { apply, partTransforms, type PartId } from '../rig/transforms';
import { ATLAS_SIZE, atlasSvg, packAtlas, rasteriseAtlas, type UmboPalette } from './umbo-atlas';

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

const VERTEX = `
attribute vec2 light;
varying vec2 vUv;
varying vec2 vLight;
void main() {
  vUv = uv;
  vLight = light;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const FRAGMENT = `
uniform sampler2D atlas;
uniform float emissiveOnly;
varying vec2 vUv;
varying vec2 vLight;
void main() {
  vec4 texel = texture2D(atlas, vUv) * mix(1.0, vLight.y, emissiveOnly);
  gl_FragColor = vec4(texel.rgb, texel.a * (1.0 - vLight.x));
}`;

const CORNERS = [[0, 1], [2, 1], [2, 3], [0, 3]] as const;

export interface Umbo {
  readonly object: Object3D;
  /** Poses the parts. The object's own position is the feet, in tiles. */
  readonly setPose: (pose: Pose) => void;
}

/** Every part as one quad of one mesh, in draw order, so Umbo costs a single draw call. */
export function createUmbo(palette: UmboPalette = UMBO.palettes.violet): Umbo {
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

  const atlas: { value: Texture | null } = { value: null };
  const material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: { atlas, emissiveOnly: { value: 0 } },
    transparent: true,
    premultipliedAlpha: true,
    depthWrite: false,
    side: DoubleSide,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.visible = false;

  void rasteriseAtlas(atlasSvg(drawingsById(), layout, palette)).then((texture) => {
    atlas.value = texture;
    mesh.visible = true;
  });

  return {
    object: mesh,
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
