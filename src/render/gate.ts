import { Group, Mesh, PlaneGeometry, ShaderMaterial } from 'three';
import type { Shrine } from '../level/entities';
import type { Rect } from '../sim/types';
import { BANDS_GLSL, bandUniforms, rgb, type SharedUniforms } from './glsl';
import { TERRAIN_COLOR } from './terrain';

/** The gate's quad, in tiles, with room over the arch for its light to rise and fade out. */
const WIDTH = 4.4;
const HEIGHT = 5.4;
/** Behind Umbo, who walks up to it. */
const GATE_Z = -0.02;
const MINT = rgb(0x52ffc6);
/**
 * The drawing, in tiles from the base. Two stalks grow from the ledge and lean together into a pointed arch: `ARCH` is
 * its outside and `DOOR` the opening, each `half` wide at the base and closing to a point at `top`. The stalks spread
 * by `FOOT.spread` where they root, and the whole arch bends with `LEAN`.
 */
const ARCH = { half: 1, top: 2.85 };
const DOOR = { half: 0.62, top: 2.25 };
const POWER = 3.2;
const FOOT = { spread: 0.14, rise: 0.2 };
const LEAN = { amplitude: 0.09, frequency: 1.5, phase: 0.5 };
/** The veil's hem hangs this far over the ledge. */
const HEM = 0.1;
const glsl = (v: number) => v.toFixed(3);
const leanAt = (y: number) => (LEAN.amplitude * Math.sin(y * LEAN.frequency + LEAN.phase) * y) / ARCH.top;
const archHalf = (y: number) => ARCH.half * (1 - (y / ARCH.top) ** POWER) + FOOT.spread * Math.exp(-y / FOOT.rise);
/** Rows a thousandth of a tile apart, enough to find the drawing's edges to well under a twentieth of a tile. */
const ROW = 0.001;

/** The gate's drawn shape in tiles from its base, the arch and its feet, which the sim's touch reach must match. */
export function drawnGate(): Rect {
  let left = 0;
  let right = 0;
  for (let y = 0; y <= ARCH.top; y += ROW) {
    left = Math.min(left, leanAt(y) - archHalf(y));
    right = Math.max(right, leanAt(y) + archHalf(y));
  }
  return { left, bottom: 0, right, top: ARCH.top };
}

const VERTEX = `
varying vec2 vUv;
varying float vH;
void main() {
  vUv = uv;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vH = world.y;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

// A door grown, not built: two dark stalks that lean into a pointed arch, closed by a veil of gills that fan down from
// the point. The veil hangs just clear of the ledge, and mint light leaks out under it.
const FRAGMENT = `
uniform vec3 mint;
uniform vec3 base;
uniform float time;
varying vec2 vUv;
varying float vH;
${BANDS_GLSL}
void main() {
  vec2 p = vec2((vUv.x - 0.5) * ${glsl(WIDTH)}, vUv.y * ${glsl(HEIGHT)});
  float aa = max(fwidth(p.y), 1e-4);
  float lean = ${glsl(LEAN.amplitude)} * sin(p.y * ${glsl(LEAN.frequency)} + ${glsl(LEAN.phase)}) * p.y / ${glsl(ARCH.top)};
  float x = p.x - lean;
  float ax = abs(x);
  float archHalf = ${glsl(ARCH.half)} * (1.0 - pow(clamp(p.y / ${glsl(ARCH.top)}, 0.0, 1.0), ${glsl(POWER)})) + ${glsl(FOOT.spread)} * exp(-p.y / ${glsl(FOOT.rise)});
  float doorHalf = ${glsl(DOOR.half)} * (1.0 - pow(clamp(p.y / ${glsl(DOOR.top)}, 0.0, 1.0), ${glsl(POWER)}));
  float arch = smoothstep(aa, -aa, ax - archHalf) * step(p.y, ${glsl(ARCH.top)});
  float door = smoothstep(aa, -aa, ax - doorHalf) * step(p.y, ${glsl(DOOR.top)});
  float stalks = arch * (1.0 - door);

  float hem = ${glsl(HEM)};
  float veil = door * smoothstep(hem - aa, hem + aa, p.y);
  float through = door - veil;

  vec3 haze = hazeAt(vH);
  vec3 dark = base * 3.0 + haze * 0.06;
  // The stalks are ringed like a stipe, and catch the haze on their outer edge.
  float outer = smoothstep(archHalf - 0.12, archHalf, ax);
  float rings = 0.5 + 0.5 * sin(p.y * 11.0 + ax * 5.0);
  float mid = mix(doorHalf, archHalf, 0.5);
  float vein = exp(-pow((ax - mid - 0.03 * sin(p.y * 7.0)) / 0.03, 2.0)) * step(p.y, ${glsl(DOOR.top + 0.2)});
  vec3 color = stalks * (dark + haze * (0.06 * rings + 0.45 * outer + 0.12 * vein));

  // Gills fan down from over the point, darker toward the stalks.
  float fan = x / max(${glsl(DOOR.top + 0.9)} - p.y, 0.3);
  float gills = 0.5 + 0.5 * cos(fan * 50.0);
  float shade = 1.0 - 0.5 * smoothstep(0.0, doorHalf, ax);
  color += veil * (dark + haze * (0.26 + 0.32 * gills) * shade);

  color += through * haze * 0.3;

  // Mint only at the opening: the light under the hem, which breathes, and the door's lip beside it.
  float breath = 0.75 + 0.2 * sin(time * 1.9);
  float under = through * exp(-pow((hem - p.y) / 0.07, 2.0)) * breath;
  float lip = arch * exp(-pow((ax - doorHalf) / 0.03, 2.0)) * step(p.y, hem) * step(p.y, ${glsl(DOOR.top)}) * breath;
  color += mint * (under + lip * (1.0 - through * 0.5));

  // Light leaks along the ledge, gone before the quad's edge.
  vec2 edge = min(vUv, 1.0 - vUv);
  float window = smoothstep(0.0, 0.18, min(edge.x, edge.y));
  float leak = 0.3 * breath * exp(-length(vec2(x * 1.4, p.y * 4.0)) * 2.2);
  float halo = leak * (1.0 - arch) * window;
  gl_FragColor = vec4(color + mix(haze, mint, 0.7) * halo, max(arch, halo));
}`;

export interface Gates {
  readonly object: Group;
}

/** Each crown shrine of the level as a gate. */
export function createGates(shrines: readonly Shrine[], uniforms: SharedUniforms): Gates {
  const object = new Group();
  object.name = 'gates';
  const material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: { mint: { value: MINT }, base: { value: rgb(TERRAIN_COLOR) }, time: uniforms.time, ...bandUniforms(uniforms) },
    transparent: true,
    premultipliedAlpha: true,
    depthWrite: false,
  });
  const geometry = new PlaneGeometry(WIDTH, HEIGHT).translate(0, HEIGHT / 2, 0);
  shrines.forEach((shrine, i) => {
    if (shrine.kind !== 'crown') return;
    const mesh = new Mesh(geometry, material);
    mesh.name = `gate-${i}`;
    mesh.position.set(shrine.base.x, shrine.base.y, GATE_Z);
    object.add(mesh);
  });
  return { object };
}
