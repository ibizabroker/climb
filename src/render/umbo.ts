import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Mesh, type Object3D, type Texture, type Vector3 } from 'three';
import { UMBO } from '../art/umbo/spec';
import type { Pose } from '../rig/pose';
import { apply, partTransforms, type PartId } from '../rig/transforms';
import { ATLAS_SIZE, atlasSvg, packAtlas, rasteriseAtlas, type UmboPalette } from './umbo-atlas';
import { createSilhouetteMaterial, createUmboMaterial } from './umbo-material';
import { HIDDEN, type UmboLook } from './umbo-look';

/** Parts whose edges catch the world's glow. Eyes and spots sit inside other parts, so their edges stay dark. */
export const RIMMED: ReadonlySet<PartId> = new Set(['body', 'cap', 'arm_back', 'arm_front', 'foot_back', 'foot_front', 'tassel_back', 'tassel_front']);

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
  /** The colour of the world's glow behind Umbo, which its edges catch, as raw sRGB. */
  readonly setRimColor: (color: Vector3) => void;
  /** Brightens the emissive parts only, 0 for none, so a cap spot can flash without Umbo glowing. */
  readonly setSpark: (amount: number) => void;
  /** How far the emissive parts have turned from mint to the sick red, 0 to 1. */
  readonly setSick: (sick: number) => void;
  readonly setOpacity: (opacity: number) => void;
  readonly look: UmboLook;
  /** A mesh of Umbo's shape in one flat colour, raw sRGB, sharing its pose: wherever it is placed, it holds the pose Umbo holds now. */
  readonly silhouette: (color: Vector3) => { readonly mesh: Mesh; readonly setOpacity: (opacity: number) => void };
}

/** Every part as one quad of one mesh, in draw order, so Umbo costs a single draw call. */
export function createUmbo(palette: UmboPalette, look: UmboLook): Umbo {
  const layout = packAtlas();
  const count = UMBO.parts.length;
  const positions = new BufferAttribute(new Float32Array(count * 12), 3).setUsage(DynamicDrawUsage);
  const uvs = new Float32Array(count * 8);
  const flags = new Float32Array(count * 12);
  const indices: number[] = [];

  UMBO.parts.forEach(({ id }, part) => {
    const cell = layout[id];
    const u = [cell.x / ATLAS_SIZE, (cell.x + cell.width) / ATLAS_SIZE];
    const v = [1 - cell.y / ATLAS_SIZE, 1 - (cell.y + cell.height) / ATLAS_SIZE];
    [u[0], v[0], u[1], v[0], u[1], v[1], u[0], v[1]].forEach((value, i) => {
      uvs[part * 8 + i] = value ?? 0;
    });
    for (let corner = 0; corner < 4; corner++) {
      flags.set([HIDDEN.has(id) ? 1 : 0, look.emissive.has(id) ? 1 : 0, RIMMED.has(id) ? 1 : 0], part * 12 + corner * 3);
    }
    const first = part * 4;
    indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
  });

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', positions);
  geometry.setAttribute('uv', new BufferAttribute(uvs, 2));
  geometry.setAttribute('flags', new BufferAttribute(flags, 3));
  geometry.setIndex(indices);

  const { material, setAtlas } = createUmboMaterial(look.rim);
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.visible = false;

  const silhouettes: ((texture: Texture) => void)[] = [];
  let atlas: Texture | null = null;
  const ready = rasteriseAtlas(atlasSvg(drawingsById(), layout, palette)).then((texture) => {
    setAtlas(texture);
    atlas = texture;
    for (const set of silhouettes) set(texture);
    mesh.visible = true;
  });

  return {
    object: mesh,
    ready,
    look,
    setRimColor(color) {
      material.uniforms.rimColor?.value.copy(color);
    },
    setSpark(amount) {
      const uniform = material.uniforms.spark;
      if (uniform) uniform.value = amount;
    },
    setSick(sick) {
      const uniform = material.uniforms.sick;
      if (uniform) uniform.value = sick;
    },
    setOpacity(opacity) {
      const uniform = material.uniforms.opacity;
      if (uniform) uniform.value = opacity;
    },
    setEmissiveOnly(on) {
      const uniform = material.uniforms.emissiveOnly;
      if (uniform) uniform.value = on ? 1 : 0;
    },
    silhouette(color) {
      const flat = createSilhouetteMaterial(color);
      if (atlas) flat.setAtlas(atlas);
      else silhouettes.push(flat.setAtlas);
      const ghost = new Mesh(geometry, flat.material);
      ghost.frustumCulled = false;
      return {
        mesh: ghost,
        setOpacity(opacity) {
          const uniform = flat.material.uniforms.opacity;
          if (uniform) uniform.value = opacity;
        },
      };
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
