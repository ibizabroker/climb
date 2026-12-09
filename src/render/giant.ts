import { Mesh, PlaneGeometry, ShaderMaterial, Vector2 } from 'three';
import { NOISE } from './glsl';

/** Everything the two layers read. `look` is the view's centre and `extent` its half size, in tiles; `peak` is the top of the cap. */
export const giantUniforms = () => ({
  look: { value: new Vector2() },
  extent: { value: new Vector2(1, 1) },
  peak: { value: new Vector2() },
  time: { value: 0 },
  split: { value: 0 },
  dawn: { value: 0 },
  open: { value: 0 },
  ribs: { value: 0 },
  pour: { value: 0 },
  shown: { value: 0 },
});
export type GiantUniforms = ReturnType<typeof giantUniforms>;

const VERTEX = `
uniform vec2 extent;
varying vec2 vAt;
varying vec2 vScreen;
uniform vec2 look;
void main() {
  vScreen = vec2(position.x * 2.0 * extent.x / extent.y, position.y * 2.0);
  vAt = look + position.xy * 2.0 * extent;
  gl_Position = vec4(position.xy * 2.0, 0.0, 1.0);
}`;

// The open sky, in screen heights from the middle: stars and an aurora, then dawn over a far sea of caps.
const SKY = `
uniform float time;
uniform float dawn;
varying vec2 vAt;
varying vec2 vScreen;
${NOISE}
vec3 openSky(vec2 q) {
  float horizon = mix(-1.7, -0.62, dawn);
  float up = q.y - horizon;
  vec3 night = mix(vec3(0.27, 0.19, 0.5), vec3(0.075, 0.065, 0.2), smoothstep(0.0, 2.4, up));
  vec3 day = mix(vec3(1.0, 0.9, 0.74), vec3(0.98, 0.66, 0.5), smoothstep(0.0, 0.34, up));
  day = mix(day, vec3(0.72, 0.39, 0.55), smoothstep(0.25, 0.8, up));
  day = mix(day, vec3(0.28, 0.2, 0.48), smoothstep(0.7, 1.65, up));
  vec3 color = mix(night, day, dawn);
  vec2 grid = q * 17.0;
  vec2 cell = floor(grid);
  float pick = hash12(cell);
  vec2 from = fract(grid) - 0.2 - 0.6 * vec2(hash12(cell + 3.1), hash12(cell + 7.7));
  float star = exp(-dot(from, from) * mix(500.0, 130.0, pick * pick)) * step(0.45, pick) * (0.7 + 0.3 * sin(time * (1.0 + pick * 2.0) + pick * 40.0));
  color += vec3(1.0, 0.93, 0.86) * star * (1.0 - dawn * smoothstep(1.7, 0.6, up));
  float hem = q.y - 0.16 - 0.17 * sin(q.x * 2.3 + time * 0.12) - 0.3 * (vnoise(vec2(q.x * 1.6 + time * 0.05, 2.0)) - 0.5);
  float ray = 0.35 + 0.65 * vnoise(vec2(q.x * 11.0 + time * 0.14, hem * 0.8));
  float veil = (hem > 0.0 ? exp(-hem * 2.8) : exp(-hem * hem * 260.0)) * ray;
  color += (vec3(0.42, 0.25, 0.78) + vec3(0.1, 0.3, 0.22) * exp(-abs(hem) * 11.0)) * veil * 0.62 * (1.0 - 0.75 * dawn);
  float sun = length((q - vec2(0.0, horizon + 0.05)) * vec2(0.75, 1.15));
  color += vec3(1.0, 0.7, 0.4) * 0.4 * dawn * exp(-sun * 2.8);
  // Far caps stand in the mist, each row nearer and darker, and no two alike.
  for (int k = 0; k < 3 && up < 0.2; k++) {
    float row = float(k);
    float apart = 0.3 + 0.22 * row;
    float at = q.x / apart + row * 0.37 + 0.2;
    float seed = hash12(vec2(floor(at), row + 4.0));
    float other = hash12(vec2(floor(at), row + 11.0));
    float across = (fract(at) - 0.5 + 0.12 * (other - 0.5)) / (0.16 + 0.26 * seed);
    float top = horizon - 0.04 - 0.19 * row + (0.16 + 0.05 * row) * (other - 0.45);
    float round_ = sqrt(max(0.0, 1.0 - across * across));
    float dome = top + apart * (0.1 + 0.13 * other) * round_;
    float soft = 0.006 - 0.0015 * row;
    float cap = step(abs(across), 1.0) * smoothstep(soft, -soft, q.y - dome) * smoothstep(-soft, soft, q.y - top + 0.02 * round_);
    float stem = smoothstep(soft, -soft, abs(across) * (0.16 + 0.26 * seed) * apart - 0.008 - 0.008 * row) * step(q.y, top);
    vec3 far = mix(vec3(0.97, 0.68, 0.58), vec3(0.56, 0.32, 0.5), row * 0.5);
    far = mix(far, vec3(1.0, 0.8, 0.64), 0.55 * smoothstep(top + 0.04, dome, q.y) * cap);
    far = mix(far * vec3(0.4, 0.36, 0.62), far, dawn);
    color = mix(color, far, max(cap * 0.9, stem * 0.6));
    float drift = 0.12 * vnoise(vec2(q.x * 2.2 + time * 0.05 * (row + 1.0), row * 3.0));
    float mist = smoothstep(top + 0.1, top - 0.2, q.y + drift);
    color = mix(color, mix(vec3(0.3, 0.2, 0.46), mix(vec3(1.0, 0.82, 0.68), vec3(0.86, 0.56, 0.6), row * 0.5), dawn), mist * 0.7);
  }
  return color;
}`;

// The veil tears from the top of the screen down, then its two sides draw apart. It masks whatever backdrop is behind.
const SPLIT = `
uniform float split;
${SKY}
void main() {
  float tip = mix(1.15, -2.6, smoothstep(0.0, 0.62, split));
  float above = vScreen.y - tip;
  float torn = 0.05 * (vnoise(vec2(vScreen.y * 5.0, 1.0)) - 0.5) + 0.02 * (vnoise(vec2(vScreen.y * 23.0, 5.0)) - 0.5);
  float middle = 0.12 * sin(vScreen.y * 1.7 + 0.4);
  float wide = max(above, 0.0) * mix(0.1, 0.2, split) + 3.2 * pow(smoothstep(0.35, 1.0, split), 2.0);
  float from = abs(vScreen.x - middle) - wide - torn * smoothstep(0.0, 0.5, above);
  float inside = smoothstep(0.003, -0.003, from) * step(0.0, above);
  float lip = exp(-max(from, 0.0) * 42.0) * smoothstep(0.0, 0.12, above) * (1.0 - inside);
  float spill = 0.4 * exp(-max(from, 0.0) * 5.0) * smoothstep(-0.25, 0.4, above) * (1.0 - inside);
  vec3 ivory = vec3(1.0, 0.93, 0.8);
  float alpha = max(inside, lip);
  vec3 sky = inside > 0.0 ? openSky(vScreen) : ivory;
  gl_FragColor = vec4(mix(ivory * lip, sky, inside) + ivory * vec3(0.6, 0.5, 0.75) * spill, alpha);
}`;

const GIANT = `
uniform vec2 peak;
uniform float open;
uniform float ribs;
uniform float pour;
uniform float shown;
uniform vec2 extent;
${SKY}
void main() {
  vec3 color = openSky(vScreen);
  vec2 c = vAt - peak;
  float aa = extent.y * 0.0022;
  float reach = mix(13.0, 18.5, open);
  float drop = mix(22.0, 7.0, open);
  float bulge = mix(2.7, 2.05, open);
  float gape = mix(0.4, 2.7, open);
  float ax = abs(c.x) / reach;
  float top = -drop * (1.0 - pow(max(1.0 - pow(min(ax, 1.0), bulge), 0.0), 1.0 / bulge));

  // The stem, with the skirt the veil left on it.
  float down = -drop - c.y;
  float thick = 2.0 + 0.5 * exp(-max(down, 0.0) * 0.3) + 0.018 * max(down, 0.0) + 0.12 * sin(down * 0.5);
  float stem = smoothstep(aa, -aa, abs(c.x) - thick) * step(0.0, down);
  float side = c.x / thick;
  vec3 flesh = mix(vec3(0.3, 0.2, 0.42), vec3(0.95, 0.68, 0.58), 0.18 + 0.5 * pow(abs(side), 3.0) + 0.3 * exp(-down * 0.22) * open);
  flesh *= 0.86 + 0.14 * vnoise(vec2(c.x * 4.0, c.y * 0.3));
  color = mix(color, mix(flesh, color, smoothstep(14.0, 52.0, down) * 0.85), stem);
  float skirt = (c.y + drop + 8.0 + 0.5 * cos(c.x * 1.1)) / 2.0;
  float skirtWide = thick + 1.5 * (1.0 - skirt);
  float ring = step(0.0, skirt + 0.12 * sin(c.x * 5.0)) * step(skirt, 1.0) * smoothstep(aa, -aa, abs(c.x) - skirtWide);
  color = mix(color, mix(vec3(0.46, 0.31, 0.5), vec3(1.0, 0.85, 0.72), 0.35 + 0.35 * sin(c.x / skirtWide * 13.0) * (1.0 - skirt) + 0.2 * abs(c.x) / skirtWide), ring * smoothstep(0.35, 0.8, open));

  // The cap's felt, with ribs that run from the peak round to the rim.
  float dome = smoothstep(aa, -aa, c.y - top) * step(-drop, c.y) * step(ax, 1.0);
  float depth = clamp(-c.y / drop, 0.001, 1.0);
  float span = reach * pow(max(1.0 - pow(1.0 - depth, bulge), 0.0), 1.0 / bulge);
  float turn = asin(clamp(c.x / max(span, 0.01), -1.0, 1.0));
  float strand = turn * 5.4 + 0.12 * sin(depth * 7.0 + floor(turn * 5.4) * 2.0);
  float length_ = hash12(vec2(floor(strand), 8.0));
  float rib = exp(-pow(abs(fract(strand) - 0.5) * 14.0, 2.0)) * smoothstep(0.25 + 0.8 * length_, 0.1 + 0.4 * length_, depth);
  float walked = length(c * vec2(1.0, 0.8));
  float run = smoothstep(ribs * 34.0, ribs * 34.0 - 5.0, walked) * exp(-walked * 0.045);
  vec3 felt = mix(vec3(0.02, 0.022, 0.04), mix(vec3(0.34, 0.24, 0.55), vec3(0.2, 0.12, 0.36), depth) * (0.86 + 0.28 * vnoise(c * vec2(1.3, 2.2))), dawn);
  felt += vec3(0.5, 0.26, 0.34) * dawn * 0.5 * pow(abs(turn) / 1.5708, 3.0);
  felt += vec3(1.0, 0.8, 0.66) * dawn * 0.6 * exp(-max(top - c.y, 0.0) * 2.6);
  felt += vec3(1.0, 0.9, 0.74) * (rib * run * mix(0.85, 0.2, dawn) + 0.05 * rib * dawn);
  color = mix(color, felt, dome);

  // Under it, the gills: lit from within for the first time.
  vec2 g = vec2(c.x / reach, (c.y + drop) / gape);
  float r = length(g);
  float under = smoothstep(1.0 + aa / gape, 1.0 - aa / gape, r) * smoothstep(0.02, 0.2, open);
  float angle = atan(g.y, g.x);
  float gills = mix(0.35, 0.5 + 0.5 * cos(angle * 74.0), smoothstep(0.12, 0.5, r));
  float lit = open * (0.45 + 0.55 * smoothstep(0.1, 0.85, r)) * mix(0.6, 1.0, smoothstep(1.0, -1.0, g.y));
  vec3 gill = mix(vec3(0.3, 0.14, 0.26), mix(vec3(1.0, 0.63, 0.4), vec3(1.0, 0.93, 0.78), gills), lit * (0.45 + 0.55 * gills));
  gill = mix(gill, vec3(0.34, 0.2, 0.4), smoothstep(0.955, 0.98, r));
  // The stem stands in front of the gills nearest the eye.
  color = mix(color, gill, under * (1.0 - stem * smoothstep(0.0, 1.6, down + 0.5 * (1.0 - side * side))));
  color += vec3(1.0, 0.75, 0.5) * 0.2 * open * exp(-max(down, 0.0) * 0.14) * smoothstep(reach * 1.15, reach * 0.3, abs(c.x)) * step(0.0, down) * (1.0 - under * (1.0 - stem));

  // Spores pour from the gills.
  for (int k = 0; k < 3; k++) {
    float row = float(k);
    float size = 0.9 + 0.55 * row;
    vec2 s = vec2(c.x + 0.6 * sin(c.y * 0.2 + time * 0.5 + row), c.y + time * (2.4 + 1.3 * row)) / size;
    vec2 cell = floor(s);
    float pick = hash12(cell + row * 17.0);
    vec2 from = fract(s) - 0.25 - 0.5 * vec2(pick, hash12(cell + 9.0));
    float dot_ = smoothstep(0.11, 0.03, length(from)) * step(0.5, pick);
    float fallen = smoothstep(pour * 46.0, pour * 46.0 - 9.0, down + 2.0 * pick);
    color += vec3(1.0, 0.88, 0.68) * dot_ * fallen * step(-0.5, down) * smoothstep(reach, reach * 0.8, abs(c.x)) * (1.0 - 0.55 * stem) * step(0.001, pour);
  }
  gl_FragColor = vec4(color, shown);
}`;

const layer = (name: string, fragmentShader: string, uniforms: GiantUniforms, premultipliedAlpha: boolean): Mesh => {
  const mesh = new Mesh(
    new PlaneGeometry(1, 1),
    new ShaderMaterial({ vertexShader: VERTEX, fragmentShader, uniforms, transparent: true, premultipliedAlpha, depthTest: false, depthWrite: false }),
  );
  mesh.name = name;
  mesh.frustumCulled = false;
  return mesh;
};

/** The tear in the veil, with the open sky in it, for behind the column. */
export const createSplit = (uniforms: GiantUniforms): Mesh => layer('split', SPLIT, uniforms, true);

/** The last giant under the same sky: a closed button whose cap opens, with Umbo at its peak. */
export const createGiant = (uniforms: GiantUniforms): Mesh => layer('giant', GIANT, uniforms, false);
