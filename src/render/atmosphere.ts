import {
  AdditiveBlending,
  BufferGeometry,
  DataTexture,
  Float32BufferAttribute,
  LinearFilter,
  Mesh,
  PlaneGeometry,
  RedFormat,
  RepeatWrapping,
  ShaderMaterial,
  UnsignedByteType,
} from 'three';
import { seeded } from './fungi';
import { BAND_EDGES, bandEdgeGlsl, BANDS_GLSL, NOISE, type SharedUniforms } from './glsl';
import { COLUMN_WIDTH } from './layout';

const WORLD_VERTEX = `
varying vec2 vWorld;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xy;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const backdrop = { transparent: true, depthTest: false, depthWrite: false } as const;

export const SKY_Z = -150;
/** Light wells in the sky repeat this often, in sky-plane tiles. */
const WELL_PERIOD = 110;

const [toViolet, toDusk] = BAND_EDGES;

const SKY_FRAGMENT = `
uniform float span;
uniform float time;
varying vec2 vWorld;
${NOISE}
${BANDS_GLSL}
float well(float k) {
  vec2 c = vec2(${(COLUMN_WIDTH / 2).toFixed(1)} + sin(k * 2.39) * 70.0, k * ${WELL_PERIOD.toFixed(1)} + 20.0);
  vec2 q = (vWorld - c) / vec2(95.0, 75.0);
  return exp(-dot(q, q) * 2.2);
}
void main() {
  float h = clamp(seenHeight(vWorld.y, ${SKY_Z.toFixed(1)}) / span, 0.0, 1.0);
  vec3 color = skyAt(h);
  vec3 haze = hazeAt(h);
  float k = floor(vWorld.y / ${WELL_PERIOD.toFixed(1)});
  float g = max(max(well(k - 1.0), well(k)), well(k + 1.0));
  g *= 0.85 + 0.3 * vnoise(vWorld * 0.03);
  color = mix(color, haze, g * 0.62) + glowAt(h) * pow(g, 4.0) * 0.3;
  // Where the climb starts, one great light well burns behind the column, so the first screen has a clear focus
  // that the dark near shapes stand against.
  vec2 q = (vWorld - vec2(${(COLUMN_WIDTH / 2 + 12).toFixed(1)}, 45.0)) / vec2(80.0, 70.0);
  float dawn = exp(-dot(q, q) * 1.6) * (0.85 + 0.3 * vnoise(vWorld * 0.05));
  color += haze * dawn * 0.45;
  // The violet band's own light: veils of glowing spores hang high in its sky like an aurora, a bright wavering hem
  // with faint rays rising from it, folding and drifting slowly. They hang so far off that they barely move as the
  // camera climbs, so they are placed in screen rows and columns, in column tiles from the view's centre.
  float violet = ${bandEdgeGlsl(toViolet)} * (1.0 - ${bandEdgeGlsl(toDusk)});
  if (violet > 0.002) {
    float d = cameraPosition.z;
    float across = (vWorld.x - cameraPosition.x) * d / (d - ${SKY_Z.toFixed(1)});
    float up = seenHeight(vWorld.y, ${SKY_Z.toFixed(1)}) - cameraPosition.y - 7.0 + 0.1 * (cameraPosition.y - 110.0);
    float hem = up - 2.6 * sin(across * 0.21 + time * 0.05) - 2.4 * vnoise(vec2(across * 0.16 + time * 0.03, 1.7));
    float rise = hem > 0.0 ? exp(-hem / 8.0) : exp(-hem * hem * 0.5);
    float rays = 0.45 + 0.55 * vnoise(vec2(across * 0.8 + time * 0.04, hem * 0.04 - time * 0.02));
    float fold = 0.3 + 0.7 * smoothstep(0.15, 0.75, vnoise(vec2(across * 0.08 + time * 0.012, 3.1)));
    float veil = rise * rays * fold * violet;
    float seam = exp(-hem * hem * 0.35) * fold * violet;
    color = mix(color, haze * 1.3, veil * 0.75) + glowAt(h) * (seam * 0.45 + veil * 0.12) * rays;
  }
  gl_FragColor = vec4(color, 1.0);
}`;

/**
 * The far sky: deep teal at the bottom, violet up the climb, warm amber near the top, with glowing wells of haze and
 * the violet band's veils.
 */
export function sky(columnHeight: number, time: { value: number }): Mesh {
  const material = new ShaderMaterial({
    vertexShader: WORLD_VERTEX,
    fragmentShader: SKY_FRAGMENT,
    uniforms: {
      span: { value: columnHeight },
      time,
    },
    ...backdrop,
  });
  const mesh = new Mesh(new PlaneGeometry(1200, columnHeight + 700), material);
  mesh.position.set(COLUMN_WIDTH / 2, columnHeight / 2, SKY_Z);
  mesh.frustumCulled = false;
  return mesh;
}

/** A tileable noise texture for mist, made once. */
function mistTexture(): DataTexture {
  const size = 128;
  const random = seeded(9);
  const lattice = (cells: number) => Array.from({ length: cells * cells }, random);
  const octaves = [4, 8, 16, 32].map((cells) => ({ cells, values: lattice(cells) }));
  const data = new Uint8Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let sum = 0;
      let weight = 0.5;
      for (const { cells, values } of octaves) {
        const fx = (x / size) * cells;
        const fy = (y / size) * cells;
        const ix = Math.floor(fx);
        const iy = Math.floor(fy);
        const sx = (fx - ix) ** 2 * (3 - 2 * (fx - ix));
        const sy = (fy - iy) ** 2 * (3 - 2 * (fy - iy));
        const at = (i: number, j: number) => values[((j % cells) * cells + (i % cells)) % values.length] ?? 0;
        const top = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * sx;
        const bottom = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * sx;
        sum += (top + (bottom - top) * sy) * weight;
        weight /= 2;
      }
      data[y * size + x] = Math.round(Math.min(1, sum / 0.9375) * 255);
    }
  }
  const texture = new DataTexture(data, size, size, RedFormat, UnsignedByteType);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

const MIST_FRAGMENT = `
uniform sampler2D noise;
${NOISE}
uniform float time;
uniform float strength;
uniform float drift;
uniform float span;
uniform float depth;
varying vec2 vWorld;
${BANDS_GLSL}
void main() {
  float h = clamp(seenHeight(vWorld.y, depth) / span, 0.0, 1.0);
  vec3 color = mistAt(h);
  vec2 uv = vec2(vWorld.x / 60.0 + time * drift, vWorld.y / 28.0);
  float n = texture2D(noise, uv).r * 0.65 + texture2D(noise, uv * 2.3 + vec2(-time * drift * 1.7, 0.3)).r * 0.35;
  float band = 0.55 + 0.45 * sin(vWorld.y * 0.09 + n * 2.0);
  float cloud = smoothstep(0.38, 0.85, n) * band;
  // Spores hanging in the thicker cloud catch the light and twinkle.
  vec2 grain = floor(vWorld * 2.0);
  float dot = 1.0 - smoothstep(0.05, 0.3, length(fract(vWorld * 2.0) - 0.5));
  float spore = step(0.99, hash12(grain)) * dot * (0.5 + 0.5 * sin(time * 2.0 + hash12(grain + 3.0) * 40.0));
  color += glowAt(h) * spore * smoothstep(0.45, 0.8, n) * 2.0;
  // A bright pocket of haze behind the spawn, so the first screen has a lit heart that the dark near shapes frame.
  vec2 pocket = (vWorld - vec2(${(COLUMN_WIDTH / 2).toFixed(1)}, 8.0)) / vec2(34.0, 26.0);
  float lit = exp(-(pocket.x * pocket.x + pocket.y * pocket.y) * 2.0) * (0.6 + 0.4 * n) * step(0.2, strength);
  color = mix(color, hazeAt(0.0) * 2.1, lit);
  gl_FragColor = vec4(color, max(max(cloud * strength, spore * smoothstep(0.45, 0.8, n)), lit * strength * 1.2));
}`;

/** Drifting sheets of mist at the given depths, thicker far away. */
export function mistSheets(depths: readonly number[], columnHeight: number, uniforms: SharedUniforms): Mesh[] {
  const noise = mistTexture();
  return depths.map((z, i) => {
    const material = new ShaderMaterial({
      vertexShader: WORLD_VERTEX,
      fragmentShader: MIST_FRAGMENT,
      uniforms: {
        noise: { value: noise },
        time: uniforms.time,
        strength: { value: z < -50 ? 0.42 : z < -20 ? 0.3 : 0.16 },
        drift: { value: 0.004 + i * 0.003 },
        span: { value: columnHeight },
        depth: { value: z },
      },
      ...backdrop,
    });
    const mesh = new Mesh(new PlaneGeometry(600, columnHeight + 300), material);
    mesh.position.set(COLUMN_WIDTH / 2, columnHeight / 2, z);
    mesh.frustumCulled = false;
    return mesh;
  });
}

/** The depth the light shafts hang at. */
const RAY_Z = -45;

const RAY_VERTEX = `
attribute vec3 ray;
varying vec2 vUv;
varying vec3 vRay;
varying float vY;
varying float vAcross;
void main() {
  vUv = uv;
  vRay = ray;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vY = world.y;
  // Where the ray sits across the screen, in column tiles from the centre.
  vAcross = (world.x - cameraPosition.x) * cameraPosition.z / (cameraPosition.z - world.z);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const RAY_FRAGMENT = `
uniform float time;
uniform float span;
uniform float columnFill;
varying vec2 vUv;
varying vec3 vRay;
varying float vY;
varying float vAcross;
${NOISE}
${BANDS_GLSL}
void main() {
  // Dust drifting through the shaft breaks it into streaks.
  float dust = 0.55 + 0.7 * vnoise(vec2(vUv.x * 5.0 + vRay.x, vY * 0.06 - time * 0.04));
  vec3 color = hazeAt(clamp(seenHeight(vY, ${RAY_Z.toFixed(1)}) / span, 0.0, 1.0)) * 0.7 * dust;
  // The shaft's sides waver and it thins and swells along its length, so neither side runs down the screen like a ruled
  // line.
  float wobble = vnoise(vec2(vY * 0.11 + vRay.x, time * 0.03)) - 0.5;
  float across = sin(clamp((vUv.x - 0.5) * (1.0 + 0.6 * wobble) + 0.5 + 0.25 * wobble, 0.0, 1.0) * 3.14159);
  across *= across;
  float along = smoothstep(0.0, 0.15, vUv.y) * (1.0 - smoothstep(0.35, 1.0, vUv.y));
  float shimmer = 0.65 + 0.35 * sin(time * vRay.y + vRay.x);
  // Shafts fall beside the column, not through it, so only Umbo, its trail and the spores glow inside.
  // A phone shows nothing but the column, so there they fall through it, dimmed.
  float beside = smoothstep(${(COLUMN_WIDTH / 2 - 1).toFixed(1)}, ${(COLUMN_WIDTH / 2 + 2).toFixed(1)}, abs(vAcross));
  beside = mix(beside, 1.0, 0.5 * columnFill);
  gl_FragColor = vec4(color * across * across * along * shimmer * vRay.z * beside, 1.0);
}`;

/** Soft slanted shafts of light falling from the sky wells through the canopy, added onto what is behind. */
export function godRays(columnHeight: number, time: { value: number }, columnFill: { value: number }): Mesh {
  const random = seeded(31);
  const positions: number[] = [];
  const uvs: number[] = [];
  const rays: number[] = [];
  const z = RAY_Z;
  for (let top = 30; top < columnHeight + 60; top += 38 + random() * 22) {
    const count = 3 + Math.floor(random() * 3);
    // Nearly upright, like the light cones under the giants' caps, so shafts and cones read as one light.
    const originX = COLUMN_WIDTH / 2 + (random() < 0.5 ? -1 : 1) * (16 + random() * 22);
    const lean = (random() - 0.5) * 0.12;
    for (let i = 0; i < count; i++) {
      const angle = lean + (i / count - 0.5) * 0.12 + (random() - 0.5) * 0.05;
      const length = 60 + random() * 40;
      const width = 2 + random() * 5;
      const x0 = originX + (i - count / 2) * 4;
      const dx = Math.sin(angle) * length;
      const spread = width * 1.8;
      const corners = [
        [x0 - width / 2, top],
        [x0 + width / 2, top],
        [x0 + dx + spread, top - length],
        [x0 + dx - spread, top - length],
      ] as const;
      const corner = (k: number) => corners[k] ?? corners[0];
      for (const k of [0, 3, 2, 0, 2, 1]) {
        positions.push(corner(k)[0], corner(k)[1], z);
        uvs.push(k === 0 || k === 3 ? 0 : 1, k < 2 ? 0 : 1);
        rays.push(i * 1.7 + top, 0.35 + (i % 3) * 0.17, 0.5 + 0.25 * (i % 3));
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('ray', new Float32BufferAttribute(rays, 3));
  const material = new ShaderMaterial({
    vertexShader: RAY_VERTEX,
    fragmentShader: RAY_FRAGMENT,
    uniforms: { time, span: { value: columnHeight }, columnFill },
    ...backdrop,
    blending: AdditiveBlending,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  return mesh;
}
