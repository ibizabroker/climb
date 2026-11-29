import { AdditiveBlending, BufferGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh, ShaderMaterial } from 'three';
import { BANDS_GLSL, NOISE } from './glsl';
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

type Point = readonly [number, number];

/** Flat triangles in the xy plane, each vertex with how much it glows, 0 to 1. */
class Shapes {
  readonly xy: number[] = [];
  readonly glow: number[] = [];
  /** Soft light falling from gills, as x, y, strength per vertex, added onto what is behind. */
  readonly spill: number[] = [];
  /** A soft fan of light below a cap's gills, brightest at the gills. */
  pool(cx: number, cy: number, rx: number, ry: number): void {
    const steps = 12;
    for (let i = 0; i < steps; i++) {
      const a0 = Math.PI + (Math.PI * i) / steps;
      const a1 = Math.PI + (Math.PI * (i + 1)) / steps;
      this.spill.push(cx, cy, 1, cx + Math.cos(a0) * rx, cy + Math.sin(a0) * ry, 0, cx + Math.cos(a1) * rx, cy + Math.sin(a1) * ry, 0);
    }
  }
  tri(a: Point, b: Point, c: Point, ga = 0, gb = ga, gc = gb): void {
    this.xy.push(...a, ...b, ...c);
    this.glow.push(ga, gb, gc);
  }
  quad(a: Point, b: Point, c: Point, d: Point, ga = 0, gb = ga, gc = gb, gd = gc): void {
    this.tri(a, b, c, ga, gb, gc);
    this.tri(a, c, d, ga, gc, gd);
  }
  /** A filled ellipse arc from angle `from` to `to`, glowing `centre` at its centre and `edge` at its rim. */
  fan(cx: number, cy: number, rx: number, ry: number, from: number, to: number, centre = 0, edge = centre): void {
    const steps = 16;
    for (let i = 0; i < steps; i++) {
      const a0 = from + ((to - from) * i) / steps;
      const a1 = from + ((to - from) * (i + 1)) / steps;
      this.tri([cx, cy], [cx + Math.cos(a0) * rx, cy + Math.sin(a0) * ry], [cx + Math.cos(a1) * rx, cy + Math.sin(a1) * ry], centre, edge, edge);
    }
  }
}

/** A thread of hyphae hanging from a point, swaying, with a glowing bead at its tip. */
function thread(out: Shapes, random: () => number, x: number, y: number, length: number, width: number): void {
  const steps = Math.max(4, Math.round(length / 0.7));
  const sway = (random() - 0.5) * 0.6;
  const at = (t: number): Point => [x + sway * t * t * length * 0.3 + Math.sin(t * 5 + x) * 0.15, y - t * length];
  for (let i = 0; i < steps; i++) {
    const t0 = i / steps;
    const t1 = (i + 1) / steps;
    const [x0, y0] = at(t0);
    const [x1, y1] = at(t1);
    const w0 = width * (1 - t0 * 0.6);
    const w1 = width * (1 - t1 * 0.6);
    out.quad([x0 - w0, y0], [x0 + w0, y0], [x1 + w1, y1], [x1 - w1, y1], t0 * 0.5, t0 * 0.5, t1 * 0.5, t1 * 0.5);
  }
  const [tx, ty] = at(1);
  out.fan(tx, ty, width * 2.6, width * 3.2, 0, Math.PI * 2, 1, 0.7);
}

/** Cap profiles: dome height and squareness as fractions of the radius, rim flare, and a bump at the crown. */
const PROFILES = [
  { height: 0.55, power: 2.2, flare: 0.08, bump: 0 },
  { height: 0.22, power: 3.5, flare: 0.02, bump: 0.12 },
  { height: 0.95, power: 1.5, flare: 0.22, bump: 0 },
  { height: 0.4, power: 1.2, flare: 0.05, bump: 0.05 },
] as const;

/** A cap seen from a little below: the dome, a crescent of glowing gills under it, and threads hanging from the rim. */
function cap(out: Shapes, random: () => number, x: number, y: number, radius: number, stalkWidth: number, threads: boolean): void {
  const profile = PROFILES[Math.floor(random() * PROFILES.length)] ?? PROFILES[0];
  const height = radius * profile.height * (0.8 + random() * 0.4);
  const flare = radius * profile.flare;
  const under = radius * 0.24;
  out.pool(x, y - flare * 0.5 - under * 0.5, radius * 1.25, radius * 1.3);
  out.fan(x, y - flare * 0.5, radius, under, Math.PI, Math.PI * 2, 0.55, 1);
  const gills = Math.round(8 + radius * 2.4);
  for (let i = 0; i <= gills; i++) {
    const t = i / gills;
    const a = Math.PI + (0.04 + t * 0.92) * Math.PI;
    const rimX = x + Math.cos(a) * radius * 0.96;
    const rimY = y - flare * 0.5 + Math.sin(a) * under * 0.94;
    const w = radius * 0.012;
    const root = x + (t - 0.5) * stalkWidth * 1.6;
    out.tri([root - w, y], [root + w, y], [rimX, rimY], 0.2, 0.2, 0.45);
  }
  const top = (u: number): Point => {
    const a = Math.abs(u);
    const dome = height * Math.pow(Math.max(0, 1 - Math.pow(a, profile.power)), 1 / profile.power);
    return [x + u * radius, y + dome + radius * profile.bump * Math.exp(-u * u * 30) - flare * Math.pow(a, 6)];
  };
  const steps = 22;
  for (let i = 0; i < steps; i++) {
    const u0 = -1 + (2 * i) / steps;
    const u1 = -1 + (2 * (i + 1)) / steps;
    out.tri([x, y], top(u0), top(u1));
  }
  out.quad(top(-1), [x - radius * 0.97, y - flare - under * 0.12], [x + radius * 0.97, y - flare - under * 0.12], top(1));
  out.fan(x, y - flare * 0.5, radius, under * 0.4, Math.PI, Math.PI * 2, 0, 0.9);
  const spots = random() < 0.5 ? Math.floor(random() * 6) : 0;
  for (let i = 0; i < spots; i++) {
    const u = (random() * 2 - 1) * 0.75;
    const [sx, sy] = top(u);
    const s = radius * (0.04 + random() * 0.05);
    out.fan(sx, sy - (sy - y) * (0.2 + random() * 0.5), s * 1.5, s, 0, Math.PI * 2, 0.75, 0.35);
  }
  if (!threads) return;
  for (let i = 0; i < 1 + random() * 4; i++) {
    const t = random() * 1.8 - 0.9;
    thread(out, random, x + t * radius, y - flare * 0.5 - Math.sqrt(1 - t * t) * under * 0.9, radius * (0.3 + random() * 1.4), Math.max(0.04, radius * 0.01));
  }
}

/** A bracket fungus on the side of a stalk, a flat half-disc with glowing gills along its underside. */
function shelf(out: Shapes, x: number, y: number, side: number, size: number): void {
  const from = side > 0 ? -Math.PI / 2 : Math.PI / 2;
  out.fan(x, y, size, size * 0.42, from, from + Math.PI * side, 0, 0);
  out.fan(x, y - size * 0.08, size * 0.96, size * 0.12, Math.PI, Math.PI * 2, 0.2, 0.85);
}

export interface FungusLayer {
  readonly seed: number;
  readonly z: number;
  /** Stalks across this half-width either side of the column's centre. */
  readonly halfWidth: number;
  readonly stalks: number;
  readonly width: number;
  /** Keep stalks this far from the column's centre, so near layers frame the column instead of crossing it. */
  readonly clear: number;
  /** How much of the sky colour at its height the layer takes, so nearer layers are darker. */
  readonly shade: number;
  readonly mistAmount: number;
  /** How bright the gills of this layer glow, 0 to 1. Far layers glow dimmer, lost in mist. */
  readonly glow: number;
  /** Nothing of this layer draws within this many tiles of the column's centre, where it would project inside the column. */
  readonly keepOut: number;
  /** Shelf fungi on the stalks and threads from the caps. */
  readonly detail: boolean;
  /** One giant stalk either side, climbing the whole tower, instead of colonies of whole mushrooms. */
  readonly wall?: boolean;
}

/** The edge of a giant stalk too near to see whole, with brackets stepping up it and threads hanging from them. */
function stalkWall(out: Shapes, random: () => number, x: number, side: number, bottom: number, top: number, width: number): void {
  const edge = (y: number) => x + side * (Math.sin(y * 0.031) * width * 1.4 + Math.sin(y * 0.13 + x) * width * 0.2);
  for (let y = bottom; y < top; y += 2) {
    const thick = (v: number) => width * (2.6 + 1.2 * Math.sin(v * 0.023 + 1));
    out.quad([edge(y), y], [edge(y) + side * thick(y), y], [edge(y + 2) + side * thick(y + 2), y + 2], [edge(y + 2), y + 2]);
    out.quad([edge(y) - side * 0.06, y], [edge(y) + side * 0.1, y], [edge(y + 2) + side * 0.1, y + 2], [edge(y + 2) - side * 0.06, y + 2], 0.3, 0, 0, 0.3);
  }
  for (let y = bottom + random() * 6; y < top; y += 5 + random() * 9) {
    const size = width * (0.8 + random() * 1.6);
    shelf(out, edge(y) + side * size * 0.2, y, -side, size);
    for (let t = 0; t < random() * 3; t++) {
      thread(out, random, edge(y) - side * size * (0.2 + random() * 0.7), y - size * 0.12, 1 + random() * 5, 0.045);
    }
  }
}

/** A column of giant mushrooms climbing the tower, each growing from behind the cap below. */
function colony(out: Shapes, random: () => number, x: number, bottom: number, top: number, width: number, detail: boolean): void {
  let y = bottom;
  let cx = x;
  while (y < top) {
    const w = width * (0.6 + random() * 0.7);
    const height = w * (9 + random() * 16);
    const lean = (random() - 0.5) * 0.25;
    const at = (t: number): Point => [cx + Math.sin(t * Math.PI) * lean * height * 0.15 + lean * t * height * 0.2, y + t * height];
    const steps = Math.max(4, Math.round(height / 2.5));
    for (let i = 0; i < steps; i++) {
      const t0 = i / steps;
      const t1 = (i + 1) / steps;
      const s0 = w * (1 + 0.6 * Math.exp(-t0 * 8)) * (1 - 0.15 * t0);
      const s1 = w * (1 + 0.6 * Math.exp(-t1 * 8)) * (1 - 0.15 * t1);
      const [x0, y0] = at(t0);
      const [x1, y1] = at(t1);
      out.quad([x0 - s0, y0], [x0 + s0, y0], [x1 + s1, y1], [x1 - s1, y1]);
    }
    const [capX, capY] = at(1);
    const ring = at(0.86);
    out.quad([ring[0] - w * 0.9, ring[1]], [ring[0] + w * 0.9, ring[1]], [ring[0] + w * 1.5, ring[1] - w * 0.9], [ring[0] - w * 1.5, ring[1] - w * 0.9], 0, 0, 0.3, 0.3);
    if (detail) {
      for (let s = 0; s < random() * 3; s++) {
        const t = 0.15 + random() * 0.6;
        const [sx, sy] = at(t);
        const side = random() < 0.5 ? -1 : 1;
        shelf(out, sx + side * w * 0.8, sy, side, w * (1.2 + random() * 1.4));
      }
    }
    cap(out, random, capX, capY, w * (3 + random() * 5), w, detail);
    y += height * (0.8 + random() * 0.7);
    cx = x + (random() - 0.5) * w * 8;
  }
}

const VERTEX = `
attribute float glow;
varying vec2 vWorld;
varying float vGlow;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xy;
  vGlow = glow;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const FRAGMENT = `
uniform float shade;
uniform float mistAmount;
uniform float glowAmount;
uniform float time;
uniform float seed;
uniform float keepOut;
uniform float span;
varying vec2 vWorld;
varying float vGlow;
${NOISE}
${BANDS_GLSL}
void main() {
  if (abs(vWorld.x - ${(COLUMN_WIDTH / 2).toFixed(1)}) < keepOut) discard;
  float h = clamp(vWorld.y / span, 0.0, 1.0);
  float band = smoothstep(0.35, 0.9, vnoise(vec2(vWorld.x * 0.02 + time * 0.01 + seed, vWorld.y * 0.045)));
  vec3 body = mix(skyAt(h) * shade, mistAt(h) * shade * 1.3, band * mistAmount);
  float pulse = 0.82 + 0.18 * sin(time * 0.7 + vWorld.x * 0.21 + vWorld.y * 0.13 + seed);
  gl_FragColor = vec4(mix(body, glowAt(h) * (0.45 + 0.65 * glowAmount) * pulse, vGlow * min(1.0, glowAmount + 0.15)), 1.0);
}`;

const SPILL_VERTEX = `
attribute float strength;
varying float vStrength;
varying float vY;
void main() {
  vStrength = strength;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vY = world.y;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const SPILL_FRAGMENT = `
uniform float glowAmount;
uniform float span;
varying float vStrength;
varying float vY;
${BANDS_GLSL}
void main() {
  gl_FragColor = vec4(glowAt(clamp(vY / span, 0.0, 1.0)) * vStrength * vStrength * 0.22 * glowAmount, 1.0);
}`;

function spillMesh(out: Shapes, z: number, glowAmount: number, span: number): Mesh {
  const positions: number[] = [];
  const strength: number[] = [];
  for (let i = 0; i < out.spill.length; i += 3) {
    positions.push(out.spill[i] ?? 0, out.spill[i + 1] ?? 0, z);
    strength.push(out.spill[i + 2] ?? 0);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('strength', new Float32BufferAttribute(strength, 1));
  const mesh = new Mesh(geometry, new ShaderMaterial({
    vertexShader: SPILL_VERTEX,
    fragmentShader: SPILL_FRAGMENT,
    uniforms: { glowAmount: { value: glowAmount }, span: { value: span } },
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: DoubleSide,
    blending: AdditiveBlending,
  }));
  mesh.frustumCulled = false;
  return mesh;
}

/** One depth of giant mushrooms as one mesh, flat-coloured, gills glowing in the colour of their height, and one more for the light they spill. */
export function fungusLayer(layer: FungusLayer, bottom: number, top: number, time: { value: number }, span: number): Group {
  const random = seeded(layer.seed);
  const out = new Shapes();
  const cx = COLUMN_WIDTH / 2;
  if (layer.wall) {
    for (const side of [-1, 1]) stalkWall(out, random, cx + side * layer.clear, side, bottom, top, layer.width);
  }
  for (let i = 0; i < (layer.wall ? 0 : layer.stalks); i++) {
    const offset = layer.clear + ((i + random() * 0.8) / layer.stalks) * (layer.halfWidth - layer.clear);
    colony(out, random, cx + (i % 2 === 0 ? -offset : offset), bottom - random() * 30, top, layer.width, layer.detail);
  }
  const positions: number[] = [];
  for (let i = 0; i < out.xy.length; i += 2) positions.push(out.xy[i] ?? 0, out.xy[i + 1] ?? 0, layer.z);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('glow', new Float32BufferAttribute(out.glow, 1));
  const material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: {
      shade: { value: layer.shade },
      mistAmount: { value: layer.mistAmount },
      glowAmount: { value: layer.glow },
      seed: { value: layer.seed * 17.0 },
      keepOut: { value: layer.keepOut },
      span: { value: span },
      time,
    },
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: DoubleSide,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  const group = new Group();
  group.add(mesh, spillMesh(out, layer.z, layer.glow, span));
  return group;
}
