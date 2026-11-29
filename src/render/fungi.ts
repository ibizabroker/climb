import { AdditiveBlending, BufferGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh, ShaderMaterial } from 'three';
import { colony, stalkWall, webs } from './fungus-grow';
import { PART, Shapes, type Point } from './fungus-shapes';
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
  /** How far the layer fades into the haze colour, 0 to 1: atmospheric perspective. */
  readonly fog: number;
  /** How bright the gills of this layer glow, 0 to 1. Far layers glow dimmer, lost in mist. */
  readonly glow: number;
  /** How soft its silhouettes are, in pixels, as if out of focus. */
  readonly blur: number;
  /** Nothing of this layer draws within this many tiles of the column's centre, where it would project inside the column. */
  readonly keepOut: number;
  /** Brackets on the stalks, threads from the caps, and webs between stalks. */
  readonly detail: boolean;
  /** One giant stalk either side, climbing the whole tower, instead of colonies of whole mushrooms. */
  readonly wall?: boolean;
}

const VERTEX = `
attribute vec4 part;
attribute vec2 object;
varying vec2 vWorld;
varying vec4 vPart;
varying vec2 vObject;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xy;
  vPart = part;
  vObject = object;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const FRAGMENT = `
uniform float shade;
uniform float fog;
uniform float glowAmount;
uniform float blur;
uniform float time;
uniform float layerSeed;
uniform float keepOut;
uniform float span;
varying vec2 vWorld;
varying vec4 vPart;
varying vec2 vObject;
${NOISE}
${BANDS_GLSL}
float fbm(vec2 p) {
  return vnoise(p) * 0.55 + vnoise(p * 2.13 + 7.1) * 0.3 + vnoise(p * 4.7 + 3.3) * 0.15;
}
// Distance to the nearest cell centre, and how far the next one is beyond it, for scales and cracks.
vec2 cells(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  float d1 = 8.0;
  float d2 = 8.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y));
      vec2 o = vec2(hash12(i + g), hash12(i + g + 17.0));
      float d = length(g + o - f);
      if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) { d2 = d; }
    }
  }
  return vec2(d1, d2 - d1);
}
// 1 where a pattern of this many periods per pixel resolves, fading to 0 before it would alias.
float resolve(float periodsPerPixel) {
  return 1.0 - smoothstep(0.25, 0.6, periodsPerPixel);
}
void main() {
  if (abs(vWorld.x - ${(COLUMN_WIDTH / 2).toFixed(1)}) < keepOut) discard;
  float h = clamp(vWorld.y / span, 0.0, 1.0);
  vec3 sky = skyAt(h);
  vec3 haze = hazeAt(h);
  vec3 light = glowAt(h) * (0.45 + 0.65 * glowAmount) * (0.85 + 0.15 * sin(time * 0.7 + vWorld.x * 0.21 + vWorld.y * 0.13 + layerSeed));
  int kind = int(vPart.x + 0.5);
  vec2 q = vPart.yz;
  float edge = vPart.w;
  float seed = vObject.x;
  float size = vObject.y;
  float s = seed * 61.0 + layerSeed;
  // Each object's own tint around the sky hue: some browner, some paler.
  vec3 body = sky * shade * (0.8 + 0.4 * fract(seed * 13.7)) * mix(vec3(1.0), vec3(1.12, 0.95, 0.85), fract(seed * 5.3));
  vec3 color;
  if (kind == ${PART.stipe}) {
    float u = q.x;
    edge = abs(u);
    float facing = sqrt(max(0.0, 1.0 - u * u));
    float fibres = fbm(vec2(u * size * 2.5 + s, q.y * 0.25)) * 0.6 + vnoise(vec2(u * size * 9.0 + s, q.y * 0.9)) * 0.4 * resolve(fwidth(u * size * 9.0));
    float ridges = 0.5 + 0.5 * sin(u * size * (9.0 + 4.0 * vnoise(vec2(s, q.y * 0.02))) + fbm(vec2(u * 2.0 + s, q.y * 0.06)) * 7.0);
    ridges = mix(0.5, ridges, resolve(fwidth(u * size * 1.8)));
    color = body * (0.5 + 0.35 * facing) * (0.7 + 0.6 * fibres) * (0.75 + 0.5 * ridges);
    color += haze * (0.25 + shade * 0.4) * pow(edge, 6.0);
    color += light * exp(-q.y * 0.45) * (0.25 + 0.5 * facing) * (0.7 + 0.3 * fibres) * 0.6;
  } else if (kind == ${PART.cap}) {
    float u = q.x;
    float v = q.y;
    float facing = sqrt(max(0.0, 1.0 - u * u));
    float style = fract(seed * 7.31);
    vec2 p = vec2(u, v * 0.5) * size;
    vec2 cell = cells(p * (style < 0.33 ? 1.1 : 0.55) + s);
    float sharp = resolve(fwidth(p.x * 1.1));
    float grain = style < 0.33 ? 1.0 + (1.0 - smoothstep(0.12, 0.3, cell.x)) * 0.5 * sharp * smoothstep(0.1, 0.5, v)
      : style < 0.66 ? 1.0 - (1.0 - smoothstep(0.0, 0.06, cell.y)) * smoothstep(0.4, 0.85, v) * 0.45 * sharp
      : 0.85 + 0.15 * sin(atan(v + 0.3, u) * size * 10.0 + fbm(vec2(u * 3.0, s)) * 6.0) * resolve(fwidth(u * size * 3.0));
    float mottled = fbm(vec2(u * 3.0 + s, v * 2.0));
    color = body * (0.55 + 0.3 * facing + 0.25 * v) * grain * (0.75 + 0.5 * mottled);
    color += haze * shade * pow(edge, 4.0) * smoothstep(0.2, 0.8, v) * 0.55;
    // Light from the gills shining through the thin edge of the cap.
    float thin = (1.0 - smoothstep(0.0, 0.3, v)) * (0.4 + 0.6 * abs(u));
    color += light * thin * thin * 0.55;
  } else if (kind == ${PART.gill}) {
    float r = length(q);
    float a = atan(-q.y, q.x) / 3.14159;
    float n = floor(clamp(size * 9.0, 24.0, 260.0) * (0.85 + 0.3 * fract(seed * 3.1)));
    float jitter = vnoise(vec2(r * 3.0, s)) * 0.6;
    float g = 0.5 + 0.5 * cos(6.2832 * (a * n + jitter));
    float lamellula = 0.5 + 0.5 * cos(6.2832 * (a * n + 0.5 + jitter));
    float lines = max(g, lamellula * smoothstep(0.45, 0.65, r));
    lines = mix(0.7, lines, resolve(fwidth(a * n)));
    float through = 0.15 + 0.85 * smoothstep(0.1, 1.0, r);
    color = mix(body * 0.45, light * (0.7 + 0.7 * r * r), through) * (0.45 + 0.55 * lines);
  } else if (kind == ${PART.ring}) {
    float folds = 0.6 + 0.4 * sin(q.x * 9.0 + vnoise(vec2(q.y * 3.0, s)) * 3.0);
    edge = max(abs(q.x), smoothstep(0.55, 1.0, q.y + (vnoise(vec2(q.x * 6.0, s)) - 0.5) * 0.4));
    color = body * (0.7 + 0.5 * (1.0 - q.y)) * folds + light * (1.0 - q.y) * 0.25;
  } else if (kind == ${PART.volva}) {
    edge = max(abs(q.x), smoothstep(0.55, 1.0, q.y + (vnoise(vec2(q.x * 5.0, s)) - 0.5) * 0.5));
    color = body * (0.45 + 0.25 * sqrt(max(0.0, 1.0 - q.x * q.x))) * (0.7 + 0.5 * fbm(vec2(q.x * 4.0, q.y * 2.0 + s)));
  } else if (kind == ${PART.shelf}) {
    float r = length(q);
    float zones = 0.85 + 0.15 * sin(r * size * 4.0 + fbm(q * 3.0 + s) * 4.0) * resolve(fwidth(r * size * 0.7));
    // A pale growing margin, and the top catching the haze from above.
    color = body * (0.8 + 0.6 * q.y) * zones + haze * (0.3 + shade * 0.4) * (smoothstep(0.78, 0.97, r) * 0.6 + pow(max(q.y, 0.0), 3.0) * 0.4);
  } else if (kind == ${PART.pores}) {
    color = mix(body * 0.5, light * 0.8, 0.2 + 0.6 * length(q));
  } else if (kind == ${PART.thread}) {
    edge = abs(q.x);
    color = mix(body, light, 0.25 + 0.55 * q.y);
  } else if (kind == ${PART.bead}) {
    color = light * (1.25 - 0.6 * edge);
  } else if (kind == ${PART.wart}) {
    color = mix(body * 1.6, haze * shade * 1.2, 0.3) * (0.8 + 0.4 * q.y);
  } else {
    edge = max(edge, smoothstep(0.7, 1.0, edge + (fbm(q * size * 1.5 + s) - 0.5) * 0.5) * step(0.0, q.y));
    color = body * (0.3 + 0.25 * fbm(q * size * 0.8 + s)) * (0.7 + 0.3 * q.y) + light * smoothstep(0.3, 1.0, q.y) * 0.1;
  }
  // Nothing in the scenery is as dark as the terrain fill, so the column checks can tell them apart.
  color = max(color, sky * 0.3 + 0.035);
  float mist = smoothstep(0.35, 0.9, vnoise(vec2(vWorld.x * 0.02 + time * 0.01 + layerSeed, vWorld.y * 0.045)));
  color = mix(color, haze * 0.8, clamp(fog * (0.75 + 0.5 * mist), 0.0, 1.0));
  float inside = (1.0 - edge) / max(fwidth(edge), 1e-4);
  // Earth fades into the mist below it rather than ending in a hard underside.
  float fade = kind == ${PART.mound} ? smoothstep(-1.0, 0.3, q.y) : 1.0;
  gl_FragColor = vec4(color, clamp(inside / blur, 0.0, 1.0) * fade);
}`;

const SPILL_VERTEX = `
attribute vec2 cone;
varying vec2 vCone;
varying vec2 vWorld;
void main() {
  vCone = cone;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xy;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const SPILL_FRAGMENT = `
uniform float glowAmount;
uniform float span;
uniform float time;
varying vec2 vCone;
varying vec2 vWorld;
${NOISE}
${BANDS_GLSL}
void main() {
  float across = 1.0 - vCone.x * vCone.x;
  float down = (1.0 - vCone.y) * (1.0 - vCone.y) * smoothstep(0.0, 0.12, vCone.y);
  float streaks = 0.55 + 0.45 * vnoise(vec2(vCone.x * 5.0 + vWorld.x * 0.05, vCone.y * 0.8 - time * 0.03));
  gl_FragColor = vec4(glowAt(clamp(vWorld.y / span, 0.0, 1.0)) * across * down * streaks * 0.2 * glowAmount, 1.0);
}`;

const backdrop = { transparent: true, depthTest: false, depthWrite: false, side: DoubleSide } as const;

function spillMesh(out: Shapes, z: number, glowAmount: number, span: number, time: { value: number }): Mesh {
  const positions: number[] = [];
  const cone: number[] = [];
  for (let i = 0; i < out.spill.length; i += 4) {
    positions.push(out.spill[i] ?? 0, out.spill[i + 1] ?? 0, z);
    cone.push(out.spill[i + 2] ?? 0, out.spill[i + 3] ?? 0);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('cone', new Float32BufferAttribute(cone, 2));
  const mesh = new Mesh(geometry, new ShaderMaterial({
    vertexShader: SPILL_VERTEX,
    fragmentShader: SPILL_FRAGMENT,
    uniforms: { glowAmount: { value: glowAmount }, span: { value: span }, time },
    ...backdrop,
    blending: AdditiveBlending,
  }));
  mesh.frustumCulled = false;
  return mesh;
}

/** One depth of giant mushrooms as one mesh, shaded part by part, and one more for the light their gills cast. */
export function fungusLayer(layer: FungusLayer, bottom: number, top: number, time: { value: number }, span: number): Group {
  const random = seeded(layer.seed);
  const out = new Shapes();
  const cx = COLUMN_WIDTH / 2;
  if (layer.wall) {
    for (const side of [-1, 1]) stalkWall(out, random, cx + side * layer.clear, side, bottom, top, layer.width);
  }
  const anchors: Point[] = [];
  for (let i = 0; i < (layer.wall ? 0 : layer.stalks); i++) {
    const offset = layer.clear + ((i + random() * 0.8) / layer.stalks) * (layer.halfWidth - layer.clear);
    anchors.push(...colony(out, random, cx + (i % 2 === 0 ? -offset : offset), bottom - random() * 30, top, layer.width, layer.detail));
  }
  if (layer.detail) webs(out, random, anchors, 30);
  const positions: number[] = [];
  for (let i = 0; i < out.position.length; i += 2) positions.push(out.position[i] ?? 0, out.position[i + 1] ?? 0, layer.z);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('part', new Float32BufferAttribute(out.part, 4));
  geometry.setAttribute('object', new Float32BufferAttribute(out.object, 2));
  const material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: {
      shade: { value: layer.shade },
      fog: { value: layer.fog },
      glowAmount: { value: layer.glow },
      blur: { value: layer.blur },
      layerSeed: { value: layer.seed * 17.0 },
      keepOut: { value: layer.keepOut },
      span: { value: span },
      time,
    },
    ...backdrop,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  const group = new Group();
  group.add(mesh, spillMesh(out, layer.z, layer.glow, span, time));
  return group;
}
