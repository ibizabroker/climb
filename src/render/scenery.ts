import {
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
} from 'three';
import { COLUMN_WIDTH } from './layout';

/**
 * PLACEHOLDER SCENERY. Not art. It fills the screen outside the gameplay column until the style
 * round (M2-3) replaces it.
 *
 * To replace it, swap this file's `createScenery` and keep the contract: return an Object3D that
 * sits behind the column (z below 0), reaches far enough sideways and vertically to cover the
 * widest and tallest screen, and does no per-frame work. Parallax comes from the perspective
 * camera: a layer at a greater depth moves less on screen as the camera climbs.
 */
export function createScenery(columnHeight: number): Object3D {
  const scenery = new Group();
  scenery.name = 'placeholder-scenery';
  scenery.add(skyGradient(columnHeight));
  scenery.add(leafLayer({ z: -40, cell: [14, 28], size: [3, 8, 20, 45], color: 0x1c5560, seed: 1 }, columnHeight));
  scenery.add(leafLayer({ z: -15, cell: [18, 24], size: [2, 5, 12, 30], color: 0x0b262c, seed: 2 }, columnHeight));
  return scenery;
}

const SKY_Z = -90;
const SKY_HALF_WIDTH = 240;
const SKY_MARGIN = 150;
const SKY_STOPS = [
  { at: 0, color: 0x0e3a42 },
  { at: 0.5, color: 0x16264f },
  { at: 1, color: 0x2d1d5c },
] as const;

function skyGradient(columnHeight: number): Mesh {
  const cx = COLUMN_WIDTH / 2;
  const bottom = -SKY_MARGIN;
  const span = columnHeight + 2 * SKY_MARGIN;
  const positions: number[] = [];
  const colors: number[] = [];
  const scratch = new Color();
  for (const { at, color } of SKY_STOPS) {
    scratch.set(color);
    for (const x of [cx - SKY_HALF_WIDTH, cx + SKY_HALF_WIDTH]) {
      positions.push(x, bottom + at * span, SKY_Z);
      colors.push(scratch.r, scratch.g, scratch.b);
    }
  }
  const indices: number[] = [];
  for (let row = 0; row < SKY_STOPS.length - 1; row++) {
    const a = row * 2;
    indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  return new Mesh(geometry, new MeshBasicMaterial({ vertexColors: true, side: DoubleSide }));
}

interface LeafLayer {
  readonly z: number;
  /** Grid cell width and height in tiles. */
  readonly cell: readonly [number, number];
  /** Leaf width min and max, then height min and max. */
  readonly size: readonly [number, number, number, number];
  readonly color: number;
  readonly seed: number;
}

const LEAF_HALF_WIDTH = 160;
const LEAF_MARGIN = 100;

function leafLayer(layer: LeafLayer, columnHeight: number): Mesh {
  const random = seeded(layer.seed);
  const [cellW, cellH] = layer.cell;
  const [minW, maxW, minH, maxH] = layer.size;
  const cx = COLUMN_WIDTH / 2;
  const positions: number[] = [];
  for (let x = cx - LEAF_HALF_WIDTH; x < cx + LEAF_HALF_WIDTH; x += cellW) {
    for (let y = -LEAF_MARGIN; y < columnHeight + LEAF_MARGIN; y += cellH) {
      const px = x + random() * cellW;
      const py = y + random() * cellH;
      const halfW = (minW + random() * (maxW - minW)) / 2;
      const halfH = (minH + random() * (maxH - minH)) / 2;
      positions.push(px, py - halfH, layer.z, px + halfW, py, layer.z, px, py + halfH, layer.z);
      positions.push(px, py - halfH, layer.z, px, py + halfH, layer.z, px - halfW, py, layer.z);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  return new Mesh(geometry, new MeshBasicMaterial({ color: layer.color, side: DoubleSide }));
}

function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
