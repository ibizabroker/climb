import { Mesh, PlaneGeometry, ShaderMaterial } from 'three';
import { BANDS_GLSL, bandEdgeGlsl, NOISE, type SharedUniforms } from './glsl';
import { COLUMN_WIDTH } from './layout';

const VEIL_Z = -40;
/** Plane tiles per column tile: the fragment shader works in column tiles. */
const SCALE = 1.85;

const VERTEX = `
varying vec2 vAt;
varying vec2 vView;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vAt = vec2(world.x - ${(COLUMN_WIDTH / 2).toFixed(1)}, world.y) / ${SCALE.toFixed(2)};
  vView = (world.xy - cameraPosition.xy) * cameraPosition.z / (cameraPosition.z - world.z);
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const FRAGMENT = `
uniform float time;
varying vec2 vAt;
varying vec2 vView;
${NOISE}
${BANDS_GLSL}
// A vessel that climbs the skin and forks upward, as vec2(distance from the trunk, distance from the nearest branch).
vec2 vessels(vec2 at, float apart, float seed) {
  float wander = at.x + 5.0 * (vnoise(at * vec2(0.1, 0.07) + seed) - 0.5) + 1.6 * (vnoise(at * 0.45 + seed) - 0.5);
  float from = (fract(wander / apart) - 0.5) * apart;
  float rise = at.y - abs(from) * 1.3 + 2.5 * step(0.0, from) + 1.8 * (vnoise(at * 0.35 + seed + 7.0) - 0.5);
  return vec2(abs(from), abs(fract(rise / 5.0) - 0.5) * 3.2 + 0.016 * from * from);
}
// A lens-shaped slit in the skin, width tiles to each side, more than 0 inside it. Only some cells of the skin hold one.
float tear(vec2 at, float width) {
  vec2 cell = floor(at / vec2(9.0, 13.0));
  if (hash12(cell + 8.0) < 0.45) return -9.0;
  vec2 from = at - (cell + 0.5) * vec2(9.0, 13.0) - (vec2(hash12(cell), hash12(cell + 3.0)) - 0.5) * vec2(6.0, 5.0);
  from.x += 0.25 * from.y * (hash12(cell + 5.0) - 0.5) + 0.6 * (vnoise(at * 1.1) - 0.5);
  return width * (1.0 - from.y * from.y / (4.0 + 12.0 * width)) - abs(from.x);
}
float stars(vec2 at) {
  vec2 cell = floor(at * 1.4);
  return step(0.86, hash12(cell)) * (1.0 - smoothstep(0.03, 0.14, length(fract(at * 1.4) - 0.25 - 0.5 * vec2(hash12(cell + 2.0), hash12(cell + 4.0)))));
}
void main() {
  float h = cameraPosition.y + vView.y;
  float e1 = ${bandEdgeGlsl(0)};
  float e2 = ${bandEdgeGlsl(1)};
  float e3 = ${bandEdgeGlsl(2)};
  float sickness = 0.35 + 0.2 * e1 + 0.2 * e2 + 0.25 * e3;
  vec3 haze = hazeAt(h);
  vec3 glow = glowAt(h);
  vec2 p = vAt;

  // The skin hangs in long pleats that lean, part and meet. Its breath slides them a little.
  float big = vnoise(p * vec2(0.055, 0.032) + 11.0);
  float u = p.x + 15.0 * (big - 0.5) + 0.35 * sin(time * 0.35 + p.y * 0.07);
  float fold = 0.62 * vnoise(vec2(u * 0.085, p.y * 0.014 + 3.0)) + 0.38 * vnoise(vec2(u * 0.23 + 5.0, p.y * 0.035));
  float slope = dFdx(fold) / dFdx(p.x);

  // The moon outside, and the giants it throws on the skin as soft shadows.
  vec2 moon = (vView - vec2(5.0 * sin(h * 0.045 + time * 0.02), 4.0)) / vec2(12.0, 15.0);
  float lit = exp(-dot(moon, moon));
  float storey = floor(p.y / 34.0);
  float pick = hash12(vec2(storey, 5.0));
  vec2 giant = vec2(p.x - (pick - 0.5) * 22.0, p.y - storey * 34.0 - 19.0) / (1.0 + 0.05 * sin(time * 0.13 + storey));
  giant.x += 0.5 * sin(giant.y * 0.3 + storey);
  // The cap droops at its rim, so its shadow has no flat underside to take for a ledge.
  float dome = length(vec2(giant.x / 10.0, (giant.y + 4.0) / 11.0)) - 1.0;
  float under = giant.y + 1.5 + 0.06 * giant.x * giant.x - 2.5;
  float cap = (1.0 - smoothstep(-0.12, 0.12, dome)) * smoothstep(-1.2, 1.2, under);
  float stem = (1.0 - smoothstep(-0.8, 0.8, abs(giant.x) - 1.7 + 0.06 * giant.y)) * smoothstep(-18.0, -8.0, giant.y) * (1.0 - smoothstep(0.0, 3.0, giant.y));
  float shadow = max(cap, stem);

  // Pleats overlap like wet petals: each has one crisp edge, dark behind it, and fades across its width.
  float sheet = fold * 7.0 + 0.6 * big;
  float into = fract(sheet);
  float crease = exp(-into * 3.5) * smoothstep(0.0, 2.5 * fwidth(sheet), into);
  float lip = smoothstep(0.9, 1.0, into);

  float light = 0.3 + 0.55 * lit + 0.9 * (fold - 0.5) - 2.2 * slope - 0.6 * crease + 0.18 * lip - 0.5 * shadow;
  // Clouds cross the moon in the storm.
  float storm = e2 * (1.0 - e3);
  light -= 0.45 * storm * smoothstep(0.35, 0.75, vnoise(p * vec2(0.07, 0.1) + vec2(time * 0.12, 0.0)));
  light = clamp(light, 0.0, 1.0);
  vec3 color = mix(mix(skyAt(h), haze, 0.45), haze, smoothstep(0.0, 0.6, light));
  // Where the skin is thin the moon comes through it warm, as a lamp does through a hand.
  color = mix(color, mix(glow, vec3(1.0, 0.55, 0.85), 0.4), 0.35 * (1.0 - 0.7 * e3) * smoothstep(0.35, 1.0, light));

  // The sickness climbs in the vessels. Where it has reached, they fork, redden and beat.
  vec2 vessel = vessels(p, 15.0, 2.0);
  float ill = smoothstep(0.75 - 0.5 * sickness, 1.05 - 0.5 * sickness, vnoise(p * vec2(0.1, 0.055) + 4.0));
  float trunk = 1.0 - smoothstep(0.06, 0.24, vessel.x);
  float branch = (1.0 - smoothstep(0.03, 0.2, vessel.y)) * smoothstep(0.1, 0.55, ill);
  float beat = 0.75 + 0.25 * sin(time * 1.3 - p.y * 0.35);
  color = mix(color, mix(color * 0.8, vec3(0.8, 0.17, 0.3), ill * beat), max(trunk, branch) * (0.4 + 0.45 * ill));
  color = mix(color, vec3(0.66, 0.2, 0.34), ill * 0.4 * exp(-vessel.x * 0.4));

  // Lightning outside blooms through the skin as a slow vein. Each patch lights once in 7 s, and the ones above and
  // below it half a turn later, so a screen never has two blooms within 3 s.
  float bolt = 0.0;
  if (storm > 0.01) {
    float row = floor(p.y / 26.0);
    float turn = time / 7.0 + 0.5 * mod(row, 2.0);
    float age = fract(turn) * 7.0;
    float bloom = smoothstep(0.0, 0.3, age) * (1.0 - smoothstep(0.3, 0.95, age)) * storm;
    if (bloom > 0.0) {
      vec2 at = vec2(p.x - 12.0 * (hash12(vec2(row, floor(turn))) - 0.5), p.y - row * 26.0 - 13.0);
      float patchy = exp(-dot(at / vec2(6.0, 8.0), at / vec2(6.0, 8.0))) * bloom;
      vec2 vein = vessels(at + vec2(20.0, 0.0), 40.0, row + floor(turn));
      bolt = patchy * max(1.0 - smoothstep(0.05, 0.22, vein.x), 0.8 * (1.0 - smoothstep(0.03, 0.18, vein.y)));
      color = mix(color, glow, 0.4 * patchy);
    }
  }

  // Near the top the skin wears through. Behind the ledges a tear is a hairline of pale night; beside the column it gapes and is dark.
  float beside = smoothstep(9.0, 11.0, abs(vView.x));
  float night = 0.0;
  float hem = 0.0;
  if (e3 > 0.01) {
    float slit = tear(p, mix(0.32, 1.3, beside) * e3);
    night = smoothstep(0.0, 0.12, slit);
    hem = exp(-abs(slit) * 9.0) * step(-1.0, slit) * e3;
    color = mix(color, mix(vec3(0.36, 0.36, 0.56), vec3(0.1, 0.1, 0.26), beside), night);
  }

  // Ledges are black and Umbo is pale, so behind them the skin is held between 2.5:1 and 5:1 against the rock.
  float luma = dot(color * color, vec3(0.2126, 0.7152, 0.0722));
  color *= sqrt(clamp(luma, mix(0.092, 0.02, beside * night), 0.2) / luma);
  color += glow * (0.45 * bolt + 0.6 * stars(vAt) * night + 0.3 * hem);

  // Slow gradients this wide band in 8 bits.
  gl_FragColor = vec4(color + (hash12(gl_FragCoord.xy) - 0.5) / 170.0, 1.0);
}`;

/** The inside of the last giant's veil, lit by the moon outside. It takes the place of the sky and the giants. */
export function veil(columnHeight: number, uniforms: SharedUniforms): Mesh {
  const mesh = new Mesh(
    new PlaneGeometry(600, columnHeight + 400),
    new ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: { ...uniforms }, depthTest: false, depthWrite: false }),
  );
  mesh.position.set(COLUMN_WIDTH / 2, columnHeight / 2, VEIL_Z);
  mesh.frustumCulled = false;
  return mesh;
}
