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
import { NOISE, rgb, type SharedUniforms } from './glsl';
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
uniform vec3 light;
uniform vec3 lightColor;
uniform vec3 base;
uniform vec3 skyRim;
varying vec2 vWorld;
${NOISE}
float distanceAt(vec2 p) {
  return (texture2D(field, (p - fieldRect.xy) / fieldRect.zw).r * 2.0 - 1.0) * ${REACH.toFixed(2)};
}
void main() {
  vec2 p = vWorld;
  float d = distanceAt(p);
  if (d > 1.0) discard;
  vec2 e = vec2(0.15, 0.0);
  vec2 n = normalize(vec2(distanceAt(p + e.xy) - distanceAt(p - e.xy), distanceAt(p + e.yx) - distanceAt(p - e.yx)) + 1e-5);
  float shape = d - (vnoise(p * 1.6) * 0.17 - 0.05);
#ifdef DETAIL
  shape -= (vnoise(p * 4.7) - 0.5) * 0.08;
  float up = smoothstep(0.6, 0.95, n.y);
  float bend = sin(time * 1.3 + p.x * 0.7) * 0.06 * max(d, 0.0);
  float u = (p.x + bend) * 9.0 + vnoise(p * 0.9) * 2.0;
  float blade = hash12(vec2(floor(u), 3.0));
  float tri = 1.0 - abs(fract(u) - 0.5) * 2.0;
  shape = min(shape, d - up * (0.05 + 0.15 * blade) * pow(tri, 1.6));
  float down = smoothstep(0.6, 0.95, -n.y);
  float r = p.x * 2.6;
  float root = hash12(vec2(floor(r), 7.0));
  float len = down * max(0.0, root - 0.45) * 1.4;
  float wob = sin(d * 5.0 + floor(r) * 2.0) * 0.04;
  float across = abs((fract(r) - 0.5) / 2.6 + wob) - 0.035 * (1.0 - d / max(len, 0.01));
  shape = min(shape, max(across, d - len));
#endif
  float aa = length(fwidth(p)) * 0.6;
  float alpha = 1.0 - smoothstep(-aa, aa, shape);
  if (alpha <= 0.0) discard;
  float depth = max(-shape, 0.0);
  float rim = exp(-depth * 14.0) + exp(-depth * 4.0) * 0.2;
  vec2 toLight = light.xy - p;
  float dist = length(toLight);
  float reach = light.z / (1.0 + dist * dist * 0.16) * (1.0 - smoothstep(5.0, 9.0, dist));
  float facing = clamp(dot(n, toLight / max(dist, 0.001)) * 0.6 + 0.4, 0.0, 1.0);
  vec3 body = base * (0.85 + 0.45 * vnoise(p * 0.55 + vec2(0.0, p.x * 0.3)));
  vec3 color = body + lightColor * (rim * facing + 0.05 * exp(-depth * 1.2)) * reach
    + skyRim * rim * smoothstep(0.3, 1.0, n.y);
  gl_FragColor = vec4(color, alpha);
}`;

/** The solids drawn as one organic silhouette: lumpy rock edges, grass on tops, roots under ledges, a rim where Umbo's light reaches. */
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
      skyRim: { value: rgb(0x1a4652) },
    },
    transparent: true,
    depthWrite: false,
  });
  const mesh = new Mesh(new PlaneGeometry(COLUMN_WIDTH, columnHeight), material);
  mesh.position.set(COLUMN_WIDTH / 2, columnHeight / 2, 0);
  mesh.frustumCulled = false;
  return mesh;
}
