import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  ShaderMaterial,
} from 'three';
import type { Glow } from './glow';
import { COLUMN_WIDTH } from './layout';
import { NEON } from './palette';
import type { QualityProfile } from './quality';
import { seeded } from './seeded';
import { createMotes } from './sparks';

/**
 * Crystal shards on three depths behind the column, edged with neon, over a deep gradient sky. Parallax comes
 * from the perspective camera: a layer at a greater depth moves less on screen as the camera climbs.
 */
export function createScenery(columnHeight: number, quality: QualityProfile, glow: Glow): Object3D {
  const scenery = new Group();
  scenery.name = 'scenery';
  scenery.add(skyGradient(columnHeight));
  const shards = new ShardBuilder();
  const lines = new LineBuilder();
  for (const layer of LAYERS) addLayer(layer, columnHeight, shards, lines);
  addRings(columnHeight, lines);
  scenery.add(shards.mesh(), lines.mesh(glow));
  if (quality.fogBands) scenery.add(fogBands(columnHeight));
  scenery.add(createMotes(quality.motes, glow));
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
  /** Share of shards that carry a neon edge. */
  readonly neon: number;
  readonly seed: number;
}

const LAYERS: readonly Layer[] = [
  { z: -80, cell: [24, 40], size: [6, 14, 30, 70], dark: NEON.shardFar, lit: NEON.shardFarLit, fog: 0.55, neon: 0.15, seed: 1 },
  { z: -42, cell: [20, 34], size: [3, 8, 14, 36], dark: NEON.shardFar, lit: NEON.shardFarLit, fog: 0.15, neon: 0.3, seed: 2 },
  { z: -16, cell: [30, 44], size: [2, 6, 10, 26], dark: NEON.shardNear, lit: NEON.shardNearLit, fog: 0, neon: 0.45, seed: 3 },
];

const LAYER_MARGIN = 120;

type P = readonly [number, number];

/** Each shard is a six-sided crystal split down its ridge, the left face lit from the top left. */
function addLayer(layer: Layer, columnHeight: number, shards: ShardBuilder, lines: LineBuilder): void {
  const random = seeded(layer.seed);
  const [cellW, cellH] = layer.cell;
  const [minW, maxW, minH, maxH] = layer.size;
  const halfSpan = 30 + Math.abs(layer.z) * 1.6;
  const cx = COLUMN_WIDTH / 2;
  const fog = new Color(NEON.haze);
  const dark = new Color(layer.dark).lerp(fog, layer.fog);
  const lit = new Color(layer.lit).lerp(fog, layer.fog);
  const lineWidth = 0.05 * (1 + Math.abs(layer.z) / 44);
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
      if (random() < layer.neon) {
        const colour = random() < 0.55 ? NEON.cyan : NEON.magenta;
        lines.polyline([l2, l1, top, r1], z + 0.05, lineWidth, colour, random());
      }
    }
  }
}

const RING_Z = -58;

/** Large neon polygons hanging far out on either side, one every few screens of climb. */
function addRings(columnHeight: number, lines: LineBuilder): void {
  const random = seeded(7);
  let side = 1;
  for (let y = 10; y < columnHeight + 40; y += 45 + random() * 30) {
    const sides = random() < 0.5 ? 3 : 6;
    const radius = 7 + random() * 9;
    const cx = COLUMN_WIDTH / 2 + side * (38 + random() * 40);
    const turn = random() * Math.PI * 2;
    const points: P[] = [];
    for (let k = 0; k <= sides; k++) {
      const a = turn + (k / sides) * Math.PI * 2;
      points.push([cx + Math.cos(a) * radius, y + Math.sin(a) * radius]);
    }
    lines.polyline(points, RING_Z, 0.16, random() < 0.5 ? NEON.cyan : NEON.magenta, random());
    side = -side;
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

const LINE_VERTEX = `
attribute vec3 color;
attribute vec2 line;
varying vec3 vColor;
varying vec2 vLine;
void main() {
  vColor = color;
  vLine = line;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

/** `line.x` runs from -1 to 1 across the stroke, `line.y` is a phase for the slow pulse. */
const LINE_FRAGMENT = `
uniform float time;
varying vec3 vColor;
varying vec2 vLine;
void main() {
  float across = abs(vLine.x);
  float core = 1.0 - smoothstep(0.18, 0.3, across);
  float halo = pow(1.0 - across, 2.5) * 0.35;
  float pulse = 0.55 + 0.35 * sin(time * 0.9 + vLine.y * 6.2831);
  gl_FragColor = vec4(vColor, min((core * 0.8 + halo) * pulse, 1.0));
}`;

/**
 * Glow strokes: a crisp core with a halo baked into the quad, so the scenery needs no bloom pass. They blend over
 * what is behind them rather than adding to it, so crossing strokes never sum to a colour outside the palette.
 */
class LineBuilder {
  private readonly positions: number[] = [];
  private readonly colors: number[] = [];
  private readonly lines: number[] = [];

  polyline(points: readonly P[], z: number, width: number, hex: number, phase: number): void {
    const colour = new Color(hex);
    const halo = width * 5;
    for (let i = 0; i + 1 < points.length; i++) {
      const [ax, ay] = points[i]!;
      const [bx, by] = points[i + 1]!;
      const length = Math.hypot(bx - ax, by - ay);
      const [nx, ny] = [(-(by - ay) / length) * halo, ((bx - ax) / length) * halo];
      const corners = [
        [ax + nx, ay + ny, 1],
        [bx + nx, by + ny, 1],
        [bx - nx, by - ny, -1],
        [ax - nx, ay - ny, -1],
      ] as const;
      for (const k of [0, 1, 2, 0, 2, 3]) {
        const [x, y, side] = corners[k]!;
        this.positions.push(x, y, z);
        this.colors.push(colour.r, colour.g, colour.b);
        this.lines.push(side, phase);
      }
    }
  }

  mesh(glow: Glow): Mesh {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('color', new Float32BufferAttribute(this.colors, 3));
    geometry.setAttribute('line', new Float32BufferAttribute(this.lines, 2));
    const material = new ShaderMaterial({
      vertexShader: LINE_VERTEX,
      fragmentShader: LINE_FRAGMENT,
      uniforms: { time: glow.time },
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
    });
    return new Mesh(geometry, material);
  }
}

const FOG_VERTEX = `
attribute float band;
varying float vBand;
void main() {
  vBand = band;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const FOG_RGB = new Color(NEON.fog)
  .toArray()
  .map((c) => c.toFixed(4))
  .join(', ');

const FOG_FRAGMENT = `
varying float vBand;
void main() {
  float d = 1.0 - abs(vBand);
  gl_FragColor = vec4(vec3(${FOG_RGB}) * d * d * 0.22, 1.0);
}`;

/** Horizontal haze between the shard layers, thickest at its middle. */
function fogBands(columnHeight: number): Mesh {
  const random = seeded(9);
  const positions: number[] = [];
  const bands: number[] = [];
  for (const z of [-30, -60]) {
    for (let y = -40; y < columnHeight + 40; y += 22 + random() * 26) {
      const half = 3 + random() * 5;
      const [left, right] = [-200, 220];
      const rows = [
        [y - half, -1],
        [y, 0],
        [y + half, 1],
      ] as const;
      for (let r = 0; r < 2; r++) {
        const [y0, b0] = rows[r]!;
        const [y1, b1] = rows[r + 1]!;
        positions.push(left, y0, z, right, y0, z, right, y1, z, left, y0, z, right, y1, z, left, y1, z);
        bands.push(b0, b0, b1, b0, b1, b1);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('band', new Float32BufferAttribute(bands, 1));
  const material = new ShaderMaterial({
    vertexShader: FOG_VERTEX,
    fragmentShader: FOG_FRAGMENT,
    blending: AdditiveBlending,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
  });
  return new Mesh(geometry, material);
}
