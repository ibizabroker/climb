import {
  DataTexture,
  LinearFilter,
  Mesh,
  PlaneGeometry,
  RedFormat,
  ShaderMaterial,
  UnsignedByteType,
  Vector4,
  type Object3D,
} from 'three';
import type { Rect } from '../sim/types';
import { BANDS_GLSL, NOISE, rgb, type SharedUniforms } from './glsl';
import { MARKS } from './wake';
import { RING_LIFE, RING_STRENGTH, WAKE_REACH } from './marks';
import { COLUMN_WIDTH } from './layout';
import type { QualityProfile } from './quality';

/** The terrain's flat fill. Nothing in the scenery is this dark, so a screenshot can tell gameplay from backdrop. */
export const TERRAIN_COLOR = 0x05060a;
const TEXELS_PER_TILE = 4;
/** Distances clamp here, in tiles. Rims, grass and roots all live inside this band. */
const REACH = 1.5;
const PAD = 2;

/** Signed distance to the nearest solid edge, negative inside, as bytes. Outside the column counts as solid. */
function distanceField(solids: readonly Rect[], height: number): { data: Uint8Array; width: number; height: number } {
  const w = (COLUMN_WIDTH + 2 * PAD) * TEXELS_PER_TILE;
  const h = (height + 2 * PAD) * TEXELS_PER_TILE;
  const solid = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const x = (i + 0.5) / TEXELS_PER_TILE - PAD;
      const y = (j + 0.5) / TEXELS_PER_TILE - PAD;
      solid[j * w + i] = x < 0 || x > COLUMN_WIDTH || y < 0 ? 1 : 0;
    }
  }
  for (const { left, right, bottom, top } of solids) {
    for (let j = (bottom + PAD) * TEXELS_PER_TILE; j < (top + PAD) * TEXELS_PER_TILE; j++) {
      for (let i = (left + PAD) * TEXELS_PER_TILE; i < (right + PAD) * TEXELS_PER_TILE; i++) solid[j * w + i] = 1;
    }
  }
  const radius = Math.ceil(REACH * TEXELS_PER_TILE);
  const offsets: [number, number, number][] = [];
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) offsets.push([dx, dy, Math.hypot(dx, dy)]);
  }
  offsets.sort((a, b) => a[2] - b[2]);
  const data = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const here = solid[j * w + i];
      let nearest = radius + 0.5;
      for (const [dx, dy, length] of offsets) {
        const x = Math.min(w - 1, Math.max(0, i + dx));
        const y = Math.min(h - 1, Math.max(0, j + dy));
        if (solid[y * w + x] !== here) {
          nearest = length - 0.5;
          break;
        }
      }
      const tiles = Math.min(REACH, nearest / TEXELS_PER_TILE) * (here ? -1 : 1);
      data[j * w + i] = Math.round((tiles / REACH) * 127.5 + 127.5);
    }
  }
  return { data, width: w, height: h };
}

const VERTEX = `
varying vec2 vWorld;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xy;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const FRAGMENT = `
uniform sampler2D field;
uniform vec4 fieldRect;
uniform float time;
uniform float span;
uniform vec3 light;
uniform vec4 marks[${MARKS}];
uniform int markCount;
uniform int markRings;
uniform vec3 base;
varying vec2 vWorld;
${NOISE}
${BANDS_GLSL}
float distanceAt(vec2 p) {
  return (texture2D(field, (p - fieldRect.xy) / fieldRect.zw).r * 2.0 - 1.0) * ${REACH.toFixed(2)};
}
/** Thin lines of even pixel width where the noise crosses one half, and a soft halo around them. */
vec2 veins(vec2 q) {
  float f = vnoise(q) - 0.5;
  float px = abs(f) / max(fwidth(f), 1e-4);
  return vec2(1.0 - smoothstep(0.4, 1.3, px), exp(-px * 0.25));
}
void main() {
  vec2 p = vWorld;
  float d = distanceAt(p);
  if (d > 1.0) discard;
  vec2 e = vec2(0.15, 0.0);
  vec2 n = normalize(vec2(distanceAt(p + e.xy) - distanceAt(p - e.xy), distanceAt(p + e.yx) - distanceAt(p - e.yx)) + 1e-5);
  float shape = d - (vnoise(p * 1.6) * 0.15 - 0.05);
  // Fungi grow on the faces: caps on tops, brackets on walls, threads under ledges. "fungus" is how much of
  // the pixel is a glowing gill.
  float fungus = 0.0;
#ifdef DETAIL
  shape -= (vnoise(p * 4.7) - 0.5) * 0.07;
  float up = smoothstep(0.6, 0.95, n.y);
  float u = p.x * 2.4;
  float cell = floor(u);
  float pick = hash12(vec2(cell, 3.0));
  float size = 0.55 + 0.45 * hash12(vec2(cell, 5.0));
  float fx = (fract(u) - 0.5) / 2.4 + (hash12(vec2(cell, 9.0)) - 0.5) * 0.12;
  float tall = 0.2 * size;
  float stem = max(abs(fx) - 0.022 * size, d - tall);
  vec2 capQ = vec2(fx / (0.15 * size), (d - tall) / (0.08 * size));
  float capD = max((length(capQ) - 1.0) * 0.06 * size, tall - 0.012 - d);
  float mushroom = min(stem, capD) + (1.0 - up) + step(pick, 0.35);
  shape = min(shape, mushroom);
  fungus = max(fungus, step(mushroom, 0.0) * (smoothstep(0.03, 0.0, d - tall) * step(tall - 0.02, d) + 0.25 * step(tall, d)));
  float side = smoothstep(0.6, 0.95, abs(n.x));
  float v = p.y * 0.9;
  float row = floor(v);
  float bracket = hash12(vec2(row, floor(p.x * 0.5) + 11.0));
  float by = (fract(v) - 0.5) / 0.9;
  float reach = 0.36 * (0.6 + 0.4 * hash12(vec2(row, 13.0)));
  float t = (by + 0.1) / 0.3;
  float shelf = d - reach * sqrt(max(0.0, 1.0 - t * t)) + step(t, 0.0) + step(1.0, t) + (1.0 - side) + step(bracket, 0.6);
  shape = min(shape, shelf);
  fungus = max(fungus, step(shelf, 0.0) * smoothstep(-0.08, 0.02, d) * (smoothstep(0.3, 0.0, t) + 0.3));
  float down = smoothstep(0.6, 0.95, -n.y);
  float r = p.x * 2.6;
  float thread = hash12(vec2(floor(r), 7.0));
  float len = down * max(0.0, thread - 0.4) * 1.2;
  float across = abs((fract(r) - 0.5) / 2.6 + sin(d * 4.0 + floor(r) * 2.0 + time * 0.8) * 0.03) - 0.012;
  float bead = length(vec2((fract(r) - 0.5) / 2.6 + sin(len * 4.0 + floor(r) * 2.0 + time * 0.8) * 0.03, d - len)) - 0.035;
  float hang = min(max(across, d - len), bead) + step(len, 0.05);
  shape = min(shape, hang);
  fungus = max(fungus, step(hang, 0.0) * (smoothstep(0.0, -0.02, bead) + 0.4 * clamp(d / max(len, 0.01), 0.0, 1.0)));
  // A fringe of mycelium hairs along every face, longer here and there, their tips glowing faintly.
  vec2 tangent = vec2(-n.y, n.x);
  float hairAlong = dot(p, tangent) * 7.0;
  float hairLength = 0.03 + 0.12 * pow(hash12(vec2(floor(hairAlong), 21.0)), 3.0);
  float hair = max(abs(fract(hairAlong) - 0.5) / 7.0 - 0.018 * (1.0 - d / hairLength), d - hairLength);
  shape = min(shape, hair);
  fungus = max(fungus, step(hair, 0.0) * smoothstep(0.4, 1.0, d / hairLength) * 0.5);
#endif
  float aa = length(fwidth(p)) * 0.6;
  float alpha = 1.0 - smoothstep(-aa, aa, shape);
  if (alpha <= 0.0) discard;
  float depth = max(-shape, 0.0);
  float h = clamp(p.y / span, 0.0, 1.0);
  vec3 glow = glowAt(h);
  // Mycelium: roots running through the rock along its faces, wandering and branching, faint until Umbo
  // wakes them. Stretched along the nearest face, so they follow the rock rather than scribble across it.
  float along = dot(p, normalize(vec2(-n.y, n.x) + 1e-5));
  vec2 rootQ = vec2(along * 0.55, depth * 2.2 + vnoise(vec2(along * 0.4, 3.0)) * 1.6);
  vec2 trunk = veins(rootQ + vec2(vnoise(p * 1.3) * 0.5, 0.0));
  vec2 branch = veins(vec2(along * 1.4, depth * 4.0) + vnoise(p * 2.1) * 0.8 + 7.0);
  // Where the nearest face turns, at corners and down a thin ledge's middle, the roots' frame jumps: hide them there.
  float inRock = smoothstep(0.02, 0.12, depth) * (1.0 - smoothstep(0.08, 0.2, fwidth(along)));
  float vein = (trunk.x + branch.x * 0.6 * smoothstep(0.1, 0.8, trunk.y)) * inRock;
  float veinHalo = (trunk.y * 0.4 + branch.y * 0.12) * inRock;
  float wake = 0.0;
  float flare = 0.0;
  for (int i = 0; i < ${MARKS}; i++) {
    if (i >= markCount) break;
    vec4 m = marks[i];
    float age = time - m.z;
    // Past the rings the marks run up in height, so the first one out of reach above ends the loop.
    if (i >= markRings && m.y > p.y + ${WAKE_REACH.toFixed(1)}) break;
    vec2 off = p - m.xy;
    if (dot(off, off) > ${(WAKE_REACH ** 2).toFixed(1)} && (m.w < ${RING_STRENGTH.toFixed(1)} || age > ${RING_LIFE.toFixed(1)})) continue;
    float dist = length(off);
    float fade = exp(-age * 0.11) * smoothstep(0.0, 0.25, age + 0.05);
    wake += m.w * fade * exp(-dist * dist * 0.18);
    float ring = exp(-pow(dist - age * 4.0, 2.0) * 1.5) * exp(-age * 0.9);
    wake += step(1.5, m.w) * ring * 1.5;
    flare += step(1.5, m.w) * m.w * exp(-dist * dist * 0.25) * exp(-age * 2.2);
  }
  float near = exp(-dot(p - light.xy, p - light.xy) * 0.25) * light.z;
  wake = 1.0 - exp(-(wake * 0.45 + near * 0.6));
  float breathe = 0.85 + 0.15 * sin(time * 0.9 + p.x * 0.4 + p.y * 0.25);
  vec3 body = base * (0.85 + 0.45 * vnoise(p * 0.55 + vec2(0.0, p.x * 0.3)));
  float rim = exp(-depth * 14.0) + exp(-depth * 4.0) * 0.2;
  vec3 color = body
    + glow * vein * (0.07 + wake * 1.1)
    + glow * veinHalo * wake * 0.35
    + glow * fungus * (0.5 * breathe + flare * 1.6 + near * 0.8)
    + hazeAt(h) * rim * (0.22 * smoothstep(0.3, 1.0, n.y) + 0.08 + wake * 0.25);
  gl_FragColor = vec4(color, alpha);
}`;

/** The solids drawn as one organic silhouette: lumpy rock with mycelium veins, fungi on its faces, and the wake Umbo leaves lighting both. */
export function createTerrain(
  solids: readonly Rect[],
  height: number,
  columnHeight: number,
  uniforms: SharedUniforms,
  quality: QualityProfile,
): Object3D {
  const field = distanceField(solids, height);
  const texture = new DataTexture(field.data, field.width, field.height, RedFormat, UnsignedByteType);
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  const material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    defines: quality.terrainDetail ? { DETAIL: '' } : {},
    uniforms: {
      ...uniforms,
      field: { value: texture },
      fieldRect: { value: new Vector4(-PAD, -PAD, COLUMN_WIDTH + 2 * PAD, height + 2 * PAD) },
      base: { value: rgb(TERRAIN_COLOR) },
    },
    transparent: true,
    depthWrite: false,
  });
  const mesh = new Mesh(new PlaneGeometry(COLUMN_WIDTH, columnHeight), material);
  mesh.position.set(COLUMN_WIDTH / 2, columnHeight / 2, 0);
  mesh.frustumCulled = false;
  return mesh;
}
