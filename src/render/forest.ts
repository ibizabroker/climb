import { BufferGeometry, Float32BufferAttribute, Mesh, ShaderMaterial } from 'three';
import { NOISE, rgb } from './glsl';
import { COLUMN_WIDTH } from './layout';

export function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Triangles in the xy plane, flattened. */
type Tris = number[];

function quad(out: Tris, a: [number, number], b: [number, number], c: [number, number], d: [number, number]): void {
  out.push(...a, ...b, ...c, ...a, ...c, ...d);
}

/** A tapered limb from `from` along `angle` (radians from +x), bending as it goes. */
function limb(out: Tris, random: () => number, from: [number, number], angle: number, length: number, width: number): [number, number] {
  let [x, y] = from;
  let w = width;
  const steps = Math.max(3, Math.round(length / 2));
  const bend = (random() - 0.5) * 0.12;
  for (let i = 0; i < steps; i++) {
    const nx = x + Math.cos(angle) * (length / steps);
    const ny = y + Math.sin(angle) * (length / steps);
    const nw = w * 0.82;
    const px = -Math.sin(angle);
    const py = Math.cos(angle);
    quad(out, [x - px * w, y - py * w], [x + px * w, y + py * w], [nx + px * nw, ny + py * nw], [nx - px * nw, ny - py * nw]);
    x = nx;
    y = ny;
    w = nw;
    angle += bend;
  }
  return [x, y];
}

/** A soft leaf canopy: a few overlapping rounded blobs. */
function clump(out: Tris, random: () => number, cx: number, cy: number, rx: number, ry: number): void {
  const points = 14;
  for (let blob = 0; blob < 3; blob++) {
    const bx = cx + (random() - 0.5) * rx * 1.2;
    const by = cy + (random() - 0.3) * ry * 0.8;
    const scale = 0.6 + random() * 0.5;
    const outline: [number, number][] = [];
    for (let i = 0; i < points; i++) {
      const a = (i / points) * Math.PI * 2;
      const r = scale * (0.88 + random() * 0.18);
      outline.push([bx + Math.cos(a) * rx * r, by + Math.sin(a) * ry * r]);
    }
    outline.forEach((p, i) => out.push(bx, by, ...p, ...(outline[(i + 1) % points] ?? p)));
  }
}

/** A drooping fern frond: a curved spine with leaflets that shrink towards the tip. */
function frond(out: Tris, random: () => number, x: number, y: number, angle: number, length: number): void {
  const steps = 9;
  const droop = 0.35 + random() * 0.4;
  const at = (t: number): [number, number] => [
    x + Math.cos(angle) * t * length,
    y + Math.sin(angle) * t * length - droop * t * t * length,
  ];
  for (let i = 0; i < steps; i++) {
    const t0 = i / steps;
    const t1 = (i + 1) / steps;
    const [x0, y0] = at(t0);
    const [x1, y1] = at(t1);
    const dx = x1 - x0;
    const dy = y1 - y0;
    const norm = Math.hypot(dx, dy) || 1;
    const px = -dy / norm;
    const py = dx / norm;
    const spine = length * 0.012 * (1 - t0) + 0.02;
    quad(out, [x0 - px * spine, y0 - py * spine], [x0 + px * spine, y0 + py * spine], [x1 + px * spine, y1 + py * spine], [x1 - px * spine, y1 - py * spine]);
    const leaf = length * 0.2 * Math.sin(Math.PI * (0.15 + 0.85 * t0)) * (1 - 0.5 * t0);
    for (const side of [-1, 1]) {
      const tipX = x0 + px * side * leaf + dx * 1.6;
      const tipY = y0 + py * side * leaf + dy * 1.6 - leaf * 0.25;
      out.push(x0, y0, x1, y1, tipX, tipY);
    }
  }
}

/** A vine hanging from a point: a thin wavering strip with small leaves along it. */
function vine(out: Tris, random: () => number, x: number, y: number, length: number, width: number): void {
  const steps = Math.round(length / 0.8);
  const phase = random() * 6;
  for (let i = 0; i < steps; i++) {
    const y0 = y - (i * length) / steps;
    const y1 = y - ((i + 1) * length) / steps;
    const x0 = x + Math.sin(phase + i * 0.4) * 0.4;
    const x1 = x + Math.sin(phase + (i + 1) * 0.4) * 0.4;
    quad(out, [x0 - width, y0], [x0 + width, y0], [x1 + width, y1], [x1 - width, y1]);
  }
}

/** A giant tree trunk climbing the whole tower, with branches, clumps, and vines. */
function tree(out: Tris, random: () => number, x: number, bottom: number, top: number, width: number, fronds: number): void {
  const step = 3;
  const phase = random() * 10;
  const at = (y: number) => x + Math.sin(phase + y * 0.03) * width * 1.5 + Math.sin(phase * 2 + y * 0.11) * width * 0.25;
  for (let y = bottom; y < top; y += step) {
    const w0 = width * (0.9 + 0.15 * Math.sin(phase + y * 0.21));
    const w1 = width * (0.9 + 0.15 * Math.sin(phase + (y + step) * 0.21));
    quad(out, [at(y) - w0, y], [at(y) + w0, y], [at(y + step) + w1, y + step], [at(y + step) - w1, y + step]);
  }
  for (let y = bottom + 6 + random() * 10; y < top; y += 9 + random() * 16) {
    const side = random() < 0.5 ? -1 : 1;
    const angle = side > 0 ? 0.25 + random() * 0.6 : Math.PI - 0.25 - random() * 0.6;
    const end = limb(out, random, [at(y), y], angle, width * (4 + random() * 6), width * 0.35);
    if (fronds > 0) {
      for (let f = 0; f < fronds; f++) frond(out, random, end[0], end[1], angle + (random() - 0.5) * 1.6, width * (3 + random() * 3));
    } else {
      clump(out, random, end[0], end[1], width * (1.6 + random() * 1.6), width * (1 + random() * 0.8));
    }
    if (random() < 0.6) vine(out, random, end[0], end[1], 4 + random() * 14, Math.max(0.12, width * 0.08));
  }
}

export interface ForestLayer {
  readonly seed: number;
  readonly z: number;
  /** Trunks across this half-width either side of the column's centre. */
  readonly halfWidth: number;
  readonly trees: number;
  readonly width: number;
  /** Keep trunks this far from the column's centre, so near layers frame the column instead of crossing it. */
  readonly clear: number;
  readonly color: number;
  /** The mist colour the layer lifts towards in its mist bands. */
  readonly mist: number;
  readonly mistAmount: number;
  /** Nothing of this layer draws within this many tiles of the column's centre, where it would project inside the column. */
  readonly keepOut: number;
  /** Branch ends carry drooping fern fronds instead of rounded canopy. */
  readonly fronds: boolean;
}

const VERTEX = `
varying vec2 vWorld;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xy;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const FRAGMENT = `
uniform vec3 color;
uniform vec3 mist;
uniform float mistAmount;
uniform float time;
uniform float seed;
uniform float keepOut;
varying vec2 vWorld;
${NOISE}
void main() {
  if (abs(vWorld.x - ${(COLUMN_WIDTH / 2).toFixed(1)}) < keepOut) discard;
  float band = smoothstep(0.35, 0.9, vnoise(vec2(vWorld.x * 0.02 + time * 0.01 + seed, vWorld.y * 0.045)));
  gl_FragColor = vec4(mix(color, mist, band * mistAmount), 1.0);
}`;

/** One depth of giant trees as a single mesh, flat-coloured with drifting mist bands. */
export function forestLayer(layer: ForestLayer, bottom: number, top: number, time: { value: number }, frondsPerBranch: number): Mesh {
  const random = seeded(layer.seed);
  const out: Tris = [];
  const cx = COLUMN_WIDTH / 2;
  for (let i = 0; i < layer.trees; i++) {
    const span = layer.halfWidth - layer.clear;
    const offset = layer.clear + ((i + random() * 0.8) / layer.trees) * span;
    const x = cx + (i % 2 === 0 ? -offset : offset);
    tree(out, random, x, bottom, top, layer.width * (0.7 + random() * 0.6), layer.fronds ? frondsPerBranch : 0);
  }
  const positions: number[] = [];
  for (let i = 0; i < out.length; i += 2) positions.push(out[i] ?? 0, out[i + 1] ?? 0, layer.z);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  const material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: {
      color: { value: rgb(layer.color) },
      mist: { value: rgb(layer.mist) },
      mistAmount: { value: layer.mistAmount },
      seed: { value: layer.seed * 17.0 },
      keepOut: { value: layer.keepOut },
      time,
    },
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  return mesh;
}
