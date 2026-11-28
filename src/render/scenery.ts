import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Group,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  type Object3D,
  type WebGLRenderer,
} from 'three';
import { COLUMN_WIDTH } from './layout';
import { bakeLayer } from './paint/bake';
import type { PaintContext } from './paint/context';
import { NOISE_GLSL } from './paint/noise';
import { PAINT } from './paint/palette';
import { seeded } from './paint/seeded';

/** Camera distance for the shortest column view. Taller views sit further back and see less of each layer's sides. */
const NEAR_DISTANCE = 44;
/** Half the widest view at the column's depth, ultrawide 3440x1440, with room to spare. */
const HALF_VIEW = 44;
const HALF_HEIGHT = 24;
const CX = COLUMN_WIDTH / 2;

/** How far a layer at depth `z` must reach sideways and vertically to fill every screen. */
function reach(z: number): { halfWidth: number; halfHeight: number } {
  const grow = (NEAR_DISTANCE - z) / NEAR_DISTANCE;
  return { halfWidth: HALF_VIEW * grow, halfHeight: HALF_HEIGHT * grow };
}

/** Sky colour by tower height, shared so far layers can fade into the sky behind them. */
const SKY_GLSL = `
uniform vec3 uSky[4];
uniform float uColumnHeight;
vec3 skyAt(float y) {
  float t = clamp(y / uColumnHeight, 0.0, 1.0) * 3.0;
  vec3 a = mix(uSky[0], uSky[1], smoothstep(0.0, 1.0, t));
  vec3 b = mix(a, uSky[2], smoothstep(1.0, 2.0, t));
  return mix(b, uSky[3], smoothstep(2.0, 3.0, t));
}
`;

const WORLD_VERTEX = `
varying vec3 vWorld;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

function skyUniforms(context: PaintContext) {
  return {
    uSky: { value: PAINT.sky.map((hex) => new Color(hex)) },
    uColumnHeight: { value: context.columnHeight },
  };
}

const SKY_Z = -95;

function sky(context: PaintContext): Mesh {
  const { halfWidth, halfHeight } = reach(SKY_Z);
  const height = context.columnHeight + 2 * halfHeight;
  const geometry = new PlaneGeometry(2 * halfWidth, height);
  const material = new ShaderMaterial({
    defines: context.defines,
    uniforms: { ...context.uniforms, ...skyUniforms(context), uGlow: { value: new Color(PAINT.fogWarm) } },
    vertexShader: WORLD_VERTEX,
    fragmentShader: `
${NOISE_GLSL}
${SKY_GLSL}
uniform vec3 uGlow;
varying vec3 vWorld;
void main() {
  vec3 colour = skyAt(vWorld.y);
  vec2 p = vWorld.xy * vec2(0.025, 0.09) + vec2(uTime * 0.004, 0.0);
  float cloud = smoothstep(0.45, 0.8, fbm(p));
  colour = mix(colour, mix(colour, uGlow, 0.55), cloud * 0.5);
  float sun = 1.0 - smoothstep(0.0, 60.0, length(vWorld.xy - vec2(${CX + 40}.0, uColumnHeight * 0.12)));
  colour += uGlow * sun * sun * 0.35;
  colour += (grain(gl_FragCoord.xy) - 0.5) * 0.025;
  gl_FragColor = vec4(colour, 1.0);
  #include <colorspace_fragment>
}`,
    depthWrite: false,
  });
  const mesh = new Mesh(geometry, material);
  mesh.position.set(CX, context.columnHeight / 2, SKY_Z);
  return mesh;
}

interface Layer {
  readonly z: number;
  readonly color: number;
  /** 0 keeps the layer's own colour, 1 fades it fully into the sky behind. */
  readonly haze: number;
  /** Trunk and spire widths, min and max, in tiles. */
  readonly trunk: readonly [number, number];
  /** Sideways spacing between trunks in tiles. */
  readonly spacing: number;
  /** Leaf clump radius, min and max, in tiles. */
  readonly clump: readonly [number, number];
  /** Keep this layer out from behind the column, so it never sits behind gameplay. */
  readonly sidesOnly: boolean;
}

const LAYERS: readonly Layer[] = [
  { z: -70, color: PAINT.layers[0], haze: 0.45, trunk: [6, 14], spacing: 22, clump: [6, 11], sidesOnly: false },
  { z: -48, color: PAINT.layers[1], haze: 0.32, trunk: [4, 9], spacing: 17, clump: [4, 8], sidesOnly: false },
  { z: -30, color: PAINT.layers[2], haze: 0.2, trunk: [3, 6], spacing: 14, clump: [3, 6], sidesOnly: false },
  { z: -16, color: PAINT.layers[3], haze: 0.1, trunk: [2.5, 5], spacing: 12, clump: [2.5, 5], sidesOnly: true },
  { z: -6, color: PAINT.layers[4], haze: 0.03, trunk: [2, 4], spacing: 10, clump: [2, 4], sidesOnly: true },
];

/** Low quality keeps the farthest, middle and nearest layers, so depth still reads. */
const LOW_LAYERS = [0, 2, 4];

/** One painted dab per quad: `aUv` runs -1 to 1 across it, `aShape` is kind (0 clump, 1 trunk), seed, softness and shade. */
function dabMaterial(context: PaintContext, layer: Layer): ShaderMaterial {
  return new ShaderMaterial({
    defines: context.defines,
    uniforms: {
      ...context.uniforms,
      ...skyUniforms(context),
      uColor: { value: new Color(layer.color) },
      uRim: { value: new Color(PAINT.rim) },
      uHaze: { value: layer.haze },
    },
    vertexShader: `
attribute vec2 aUv;
attribute vec4 aShape;
varying vec2 vUv;
varying vec4 vShape;
varying vec3 vWorld;
void main() {
  vUv = aUv;
  vShape = aShape;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`,
    fragmentShader: `
${NOISE_GLSL}
${SKY_GLSL}
uniform vec3 uColor;
uniform vec3 uRim;
uniform float uHaze;
varying vec2 vUv;
varying vec4 vShape;
varying vec3 vWorld;
void main() {
  float seed = vShape.y * 37.0;
  float wobble = fbm(vWorld.xy * 0.35 + seed);
  // The wobble only ever shrinks the shape, so it never reaches the quad's straight edges.
  float r = vShape.x > 0.5 ? abs(vUv.x) / (0.8 + 0.2 * wobble) : length(vUv) / (0.68 + 0.32 * wobble);
  float alpha = 1.0 - smoothstep(1.0 - vShape.z, 1.0, r);
  if (alpha <= 0.0) discard;
  // Clumps are lit from above, trunks from the left, like a round form under a high warm sky.
  float form = vShape.x > 0.5 ? 0.5 - vUv.x * 0.5 : 0.5 + vUv.y * 0.5;
  vec3 colour = uColor * (0.7 + form * 0.45 + vShape.w * 0.15 + (fbm(vWorld.xy * 0.6 + seed) - 0.5) * 0.3);
  float lit = clamp(dot(normalize(vUv + vec2(0.0001)), vec2(-0.6, 0.8)), 0.0, 1.0) * smoothstep(0.45, 0.95, r);
  colour *= 0.92 + noise1(vWorld.xy * 1.4 + seed) * 0.16;
  colour = mix(colour, uRim, lit * 0.35 * (1.0 - uHaze));
  colour = mix(colour, skyAt(vWorld.y), uHaze);
  colour += (grain(gl_FragCoord.xy) - 0.5) * 0.03;
  gl_FragColor = vec4(colour, alpha);
  #include <colorspace_fragment>
}`,
    transparent: true,
    depthWrite: false,
  });
}

function dabLayer(context: PaintContext, layer: Layer, seed: number): Mesh {
  const random = seeded(seed);
  const between = (min: number, max: number) => min + random() * (max - min);
  const { halfWidth, halfHeight } = reach(layer.z);
  const columnHalf = (COLUMN_WIDTH / 2) * ((NEAR_DISTANCE - layer.z) / NEAR_DISTANCE);
  const top = context.columnHeight + halfHeight;
  const positions: number[] = [];
  const uvs: number[] = [];
  const shapes: number[] = [];
  const quad = (x: number, y: number, halfW: number, halfH: number, kind: number, softness: number) => {
    const shade = random();
    const s = random();
    positions.push(x - halfW, y - halfH, 0, x + halfW, y - halfH, 0, x + halfW, y + halfH, 0);
    positions.push(x - halfW, y - halfH, 0, x + halfW, y + halfH, 0, x - halfW, y + halfH, 0);
    uvs.push(-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1);
    for (let i = 0; i < 6; i++) shapes.push(kind, s, softness, shade);
  };

  for (let x = -halfWidth; x < halfWidth; x += layer.spacing * between(0.7, 1.3)) {
    const width = between(layer.trunk[0], layer.trunk[1]);
    if (layer.sidesOnly && Math.abs(x) < columnHalf + width) continue;
    quad(CX + x, context.columnHeight / 2, width / 2, context.columnHeight / 2 + halfHeight, 1, 0.12);
    for (let y = -halfHeight; y < top; y += between(6, 14)) {
      const radius = between(layer.clump[0], layer.clump[1]);
      const side = random() < 0.5 ? -1 : 1;
      const cx = x + side * (width / 2 + radius * between(0.1, 0.7));
      if (layer.sidesOnly && Math.abs(cx) < columnHalf + radius * 0.6) continue;
      quad(CX + cx, y, radius * 1.2, radius, 0, 0.3);
      for (let leaf = 0; leaf < 4; leaf++) {
        const angle = between(-0.3, Math.PI + 0.3);
        const size = radius * between(0.45, 0.75);
        quad(CX + cx + Math.cos(angle) * radius, y + Math.sin(angle) * radius * 0.7, size * 1.15, size, 0, 0.35);
      }
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('aUv', new Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('aShape', new Float32BufferAttribute(shapes, 4));
  const mesh = new Mesh(geometry, dabMaterial(context, layer));
  mesh.position.z = layer.z;
  mesh.frustumCulled = false;
  return mesh;
}

/** Soft mist drifting between the layers, warm low in the tower and cool high up. */
function fogBand(context: PaintContext, z: number, seed: number): Mesh {
  const { halfWidth, halfHeight } = reach(z);
  const geometry = new PlaneGeometry(2 * halfWidth, context.columnHeight + 2 * halfHeight);
  const material = new ShaderMaterial({
    defines: context.defines,
    uniforms: {
      ...context.uniforms,
      uColumnHeight: { value: context.columnHeight },
      uCool: { value: new Color(PAINT.fog) },
      uWarm: { value: new Color(PAINT.fogWarm) },
      uSeed: { value: seed * 13.7 },
    },
    vertexShader: WORLD_VERTEX,
    fragmentShader: `
${NOISE_GLSL}
uniform float uColumnHeight;
uniform vec3 uCool;
uniform vec3 uWarm;
uniform float uSeed;
varying vec3 vWorld;
void main() {
  vec2 p = vWorld.xy * vec2(0.04, 0.16) + vec2(uTime * 0.012 + uSeed, uSeed);
  float mist = smoothstep(0.45, 0.85, noise1(p) * 0.65 + noise1(p * 2.3 + 4.0) * 0.35) * 0.3;
  vec3 colour = mix(uWarm, uCool, smoothstep(0.0, 0.6, vWorld.y / uColumnHeight));
  gl_FragColor = vec4(colour, mist);
  #include <colorspace_fragment>
}`,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new Mesh(geometry, material);
  mesh.position.set(CX, context.columnHeight / 2, z);
  return mesh;
}

const FOG_DEPTHS = [-40, -22, -60, -11, -82];

/**
 * The painted world around the tower: a sky graded by height, layers of trunks and leaf clumps
 * that fade into it with depth, and mist between them. Parallax comes from the perspective
 * camera: a layer at a greater depth moves less on screen as the camera climbs.
 */
export function createScenery(context: PaintContext, renderer: WebGLRenderer): Object3D {
  const scenery = new Group();
  scenery.name = 'painted-scenery';
  scenery.add(sky(context));
  const layers = context.quality.sceneryLayers >= LAYERS.length ? LAYERS.map((_, i) => i) : LOW_LAYERS;
  for (const index of layers) {
    const layer = LAYERS[index];
    if (!layer) continue;
    const { halfWidth, halfHeight } = reach(layer.z);
    const margin = 2 * layer.clump[1];
    const bounds = {
      left: CX - halfWidth - margin,
      right: CX + halfWidth + margin,
      bottom: -halfHeight - margin,
      top: context.columnHeight + halfHeight + margin,
    };
    const pxPerTile = (context.quality.bakePxPerTile * NEAR_DISTANCE) / (NEAR_DISTANCE - layer.z);
    scenery.add(bakeLayer(renderer, dabLayer(context, layer, index + 1), bounds, pxPerTile));
  }
  FOG_DEPTHS.slice(0, context.quality.fogBands).forEach((z, i) => scenery.add(fogBand(context, z, i)));
  return scenery;
}
