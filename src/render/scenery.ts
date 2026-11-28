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
import { NEON } from './palette';
import { seeded } from './seeded';

/**
 * Crystal shards on three depths behind the column, over a deep gradient sky. Parallax comes
 * from the perspective camera: a layer at a greater depth moves less on screen as the camera climbs.
 */
export function createScenery(columnHeight: number): Object3D {
  const scenery = new Group();
  scenery.name = 'scenery';
  scenery.add(skyGradient(columnHeight));
  const shards = new ShardBuilder();
  for (const layer of LAYERS) addLayer(layer, columnHeight, shards);
  scenery.add(shards.mesh());
  return scenery;
}

const SKY_Z = -120;
const SKY_HALF_WIDTH = 320;
const SKY_MARGIN = 160;
const SKY_STOPS = [
  { at: 0, color: NEON.skyLow },
  { at: 0.45, color: NEON.skyMid },
  { at: 1, color: NEON.skyHigh },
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
  return new Mesh(geometry, new MeshBasicMaterial({ vertexColors: true, side: DoubleSide, depthWrite: false }));
}

interface Layer {
  readonly z: number;
  /** Grid cell width and height in tiles. One shard per cell. */
  readonly cell: readonly [number, number];
  /** Shard width min and max, then height min and max. */
  readonly size: readonly [number, number, number, number];
  readonly dark: number;
  readonly lit: number;
  /** 0 keeps the shard colours, 1 turns them to fog. */
  readonly fog: number;
  readonly seed: number;
}

const LAYERS: readonly Layer[] = [
  { z: -80, cell: [24, 40], size: [6, 14, 30, 70], dark: NEON.shardFar, lit: NEON.shardFarLit, fog: 0.55, seed: 1 },
  { z: -42, cell: [20, 34], size: [3, 8, 14, 36], dark: NEON.shardFar, lit: NEON.shardFarLit, fog: 0.15, seed: 2 },
  { z: -16, cell: [30, 44], size: [2, 6, 10, 26], dark: NEON.shardNear, lit: NEON.shardNearLit, fog: 0, seed: 3 },
];

const LAYER_MARGIN = 120;

type P = readonly [number, number];

/** Each shard is a six-sided crystal split down its ridge, the left face lit from the top left. */
function addLayer(layer: Layer, columnHeight: number, shards: ShardBuilder): void {
  const random = seeded(layer.seed);
  const [cellW, cellH] = layer.cell;
  const [minW, maxW, minH, maxH] = layer.size;
  const halfSpan = 30 + Math.abs(layer.z) * 1.6;
  const cx = COLUMN_WIDTH / 2;
  const fog = new Color(NEON.haze);
  const dark = new Color(layer.dark).lerp(fog, layer.fog);
  const lit = new Color(layer.lit).lerp(fog, layer.fog);
  for (let x = cx - halfSpan; x < cx + halfSpan; x += cellW) {
    for (let y = -LAYER_MARGIN; y < columnHeight + LAYER_MARGIN; y += cellH) {
      const px = x + random() * cellW;
      const hw = (minW + random() * (maxW - minW)) / 2;
      const h = minH + random() * (maxH - minH);
      const bottom = y + random() * cellH - h / 2;
      const z = layer.z + random() * 0.5;
      const top: P = [px + (random() - 0.5) * hw, bottom + h];
      const base: P = [px + (random() - 0.5) * hw * 0.6, bottom];
      const l1: P = [px - hw, bottom + h * (0.62 + random() * 0.2)];
      const l2: P = [px - hw * 0.85, bottom + h * (0.08 + random() * 0.15)];
      const r1: P = [px + hw, bottom + h * (0.55 + random() * 0.25)];
      const r2: P = [px + hw * 0.8, bottom + h * (0.1 + random() * 0.15)];
      shards.quad([top, l1, l2, base], z, lit);
      shards.quad([top, base, r2, r1], z, dark);
    }
  }
}

class ShardBuilder {
  private readonly positions: number[] = [];
  private readonly colors: number[] = [];

  quad([a, b, c, d]: readonly [P, P, P, P], z: number, colour: Color): void {
    for (const [x, y] of [a, b, c, a, c, d]) {
      this.positions.push(x, y, z);
      this.colors.push(colour.r, colour.g, colour.b);
    }
  }

  mesh(): Mesh {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('color', new Float32BufferAttribute(this.colors, 3));
    return new Mesh(geometry, new MeshBasicMaterial({ vertexColors: true, side: DoubleSide }));
  }
}
