import {
  BufferGeometry,
  DataTexture,
  Float32BufferAttribute,
  LinearFilter,
  Mesh,
  RedFormat,
  ShaderMaterial,
  UnsignedByteType,
  Vector4,
} from 'three';
import type { Rect } from '../sim/types';
import { BANDS_GLSL, LAMP_CONE_GLSL, LAMPS, NOISE, rgb, type SharedUniforms } from './glsl';
import { MARKS } from './wake';
import { SEARCH_STEPS, WAKE_REACH } from './marks';
import { COLUMN_WIDTH } from './layout';
import { ROCK_GLSL } from './rock';
import type { QualityProfile } from './quality';

/** The terrain's flat fill. Nothing in the scenery is this dark, so a screenshot can tell gameplay from backdrop. */
export const TERRAIN_COLOR = 0x05060a;
const TEXELS_PER_TILE = 4;
/** Distances clamp here, in tiles. Rims, grass and roots all live inside this band. */
const REACH = 1.5;
const PAD = 2;

/** The largest texture size every WebGL2 device must support, in texels on a side. */
const MAX_FIELD_ROWS = 2048;
/**
 * The tallest level the terrain is built for. The field bakes at load in time that grows with height: about 100 ms for
 * 750 tiles on a Pixel 7 preset at a quarter of CPU speed, so about half a second here. The shader's float world
 * coordinates are not the limit: drawn 16384 and 65536 tiles up, the rock showed no banding or jitter.
 */
export const MAX_LEVEL_TILES = 4096;
const RADIUS = Math.ceil(REACH * TEXELS_PER_TILE);
/** The length of a texel offset by its squared length: the bake compares whole squared lengths and looks the length up once. */
const OFFSET_LENGTH: number[] = [];
for (let dy = -RADIUS; dy <= RADIUS; dy++) {
  for (let dx = -RADIUS; dx <= RADIUS; dx++) {
    const length = Math.hypot(dx, dy);
    OFFSET_LENGTH[dx * dx + dy * dy] = Math.min(length, OFFSET_LENGTH[dx * dx + dy * dy] ?? length);
  }
}

/**
 * A window of the level's distance field: `width` x `height` texels, `TEXELS_PER_TILE` to a tile, the first one's
 * corner at (`left`, `bottom`) in tiles. A texel holds the signed distance to the nearest solid edge, negative inside,
 * as a byte. A texel's value depends only on the solids, never on the window, so two windows agree wherever they overlap.
 */
export interface Field {
  readonly data: Uint8Array;
  readonly width: number;
  readonly height: number;
  readonly left: number;
  readonly bottom: number;
}

/**
 * Bakes one window of the field. Outside the column's walls and below its floor counts as solid unless `walls` is false.
 * `left` and `bottom` are whole texels.
 */
export function bakeField(solids: readonly Rect[], left: number, bottom: number, width: number, height: number, walls = true): Field {
  // The mask reaches RADIUS texels past the window, so every texel's whole search lies inside it.
  const mw = width + 2 * RADIUS;
  const mh = height + 2 * RADIUS;
  const maskLeft = left - RADIUS / TEXELS_PER_TILE;
  const maskBottom = bottom - RADIUS / TEXELS_PER_TILE;
  const solid = new Uint8Array(mw * mh);
  for (let b = 0; b < mh; b++) {
    for (let a = 0; a < mw; a++) {
      const x = maskLeft + (a + 0.5) / TEXELS_PER_TILE;
      const y = maskBottom + (b + 0.5) / TEXELS_PER_TILE;
      solid[b * mw + a] = walls && (x < 0 || x > COLUMN_WIDTH || y < 0) ? 1 : 0;
    }
  }
  for (const rect of solids) {
    const a1 = Math.min(mw, (rect.right - maskLeft) * TEXELS_PER_TILE);
    const b1 = Math.min(mh, (rect.top - maskBottom) * TEXELS_PER_TILE);
    for (let b = Math.max(0, (rect.bottom - maskBottom) * TEXELS_PER_TILE); b < b1; b++) {
      for (let a = Math.max(0, (rect.left - maskLeft) * TEXELS_PER_TILE); a < a1; a++) solid[b * mw + a] = 1;
    }
  }
  // How far up or down each texel's column the nearest texel of the other kind is, capped past RADIUS. With it the
  // nearest edge is a search along one row, not over a square.
  const far = RADIUS + 1;
  const vertical = new Uint8Array(mw * mh);
  for (let a = 0; a < mw; a++) {
    let run = far;
    for (let b = 1; b < mh; b++) {
      run = solid[b * mw + a] === solid[(b - 1) * mw + a] ? Math.min(far, run + 1) : 1;
      vertical[b * mw + a] = run;
    }
    vertical[a] = run = far;
    for (let b = mh - 2; b >= 0; b--) {
      run = solid[b * mw + a] === solid[(b + 1) * mw + a] ? Math.min(far, run + 1) : 1;
      vertical[b * mw + a] = Math.min(vertical[b * mw + a] ?? far, run);
    }
  }
  const data = new Uint8Array(width * height);
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      const at = (j + RADIUS) * mw + i + RADIUS;
      const here = solid[at];
      let nearest = far * far;
      for (let dx = -RADIUS; dx <= RADIUS; dx++) {
        const dy = solid[at + dx] === here ? (vertical[at + dx] ?? far) : 0;
        if (dy <= RADIUS) nearest = Math.min(nearest, dx * dx + dy * dy);
      }
      // No offset is `far` long, so a texel with no edge within RADIUS reads as one past it.
      const texels = (OFFSET_LENGTH[nearest] ?? far) - 0.5;
      const tiles = Math.min(REACH, texels / TEXELS_PER_TILE) * (here ? -1 : 1);
      data[j * width + i] = Math.round((tiles / REACH) * 127.5 + 127.5);
    }
  }
  return { data, width, height, left, bottom };
}

/** A run of the column's height, drawn from `bottom` to `top` in tiles out of its own window of the field. */
export interface Strip {
  readonly bottom: number;
  readonly top: number;
  readonly field: Field;
}

/**
 * The column cut into strips whose fields each fit one texture. Strips draw abutting runs, and each field reaches PAD
 * tiles past its run (to the top of the level's field in the last), which covers every tap the shader takes around a pixel.
 */
export function terrainStrips(solids: readonly Rect[], height: number, columnHeight: number): Strip[] {
  const count = Math.max(1, Math.ceil(height / (MAX_FIELD_ROWS / TEXELS_PER_TILE - 2 * PAD)));
  const span = Math.ceil(height / count);
  return Array.from({ length: count }, (_, k) => {
    const bottom = k * span;
    const last = k === count - 1;
    const rows = ((last ? height : bottom + span) - bottom + 2 * PAD) * TEXELS_PER_TILE;
    const field = bakeField(solids, -PAD, bottom - PAD, (COLUMN_WIDTH + 2 * PAD) * TEXELS_PER_TILE, rows);
    return { bottom, top: last ? columnHeight : bottom + span, field };
  });
}

// The rock's shape and pattern come from where the mesh was built, so a moved piece carries them with it. Its light,
// wake and band colour come from where it is now.
const VERTEX = `
varying vec2 vLocal;
varying vec2 vWorld;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vLocal = position.xy;
  vWorld = world.xy;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const FRAGMENT = `
uniform sampler2D field;
uniform vec4 fieldRect;
uniform float time;
uniform vec3 light;
uniform vec3 lamps[${LAMPS}];
uniform int lampCount;
uniform vec4 marks[${MARKS}];
uniform int markCount;
uniform int markRings;
uniform vec3 base;
uniform float opacity;
varying vec2 vLocal;
varying vec2 vWorld;
${NOISE}
${LAMP_CONE_GLSL}
${ROCK_GLSL}
${BANDS_GLSL}
float distanceAt(vec2 p) {
  return (texture2D(field, (p - fieldRect.xy) / fieldRect.zw).r * 2.0 - 1.0) * ${REACH.toFixed(2)};
}
/** Coverage of a line where f crosses zero, halfWidth in f's units. Lines thinner than a pixel stay a pixel wide and dim instead. */
float stroke(float f, float halfWidth) {
  float w = max(fwidth(f), 1e-4);
  return clamp((max(halfWidth, 0.5 * w) - abs(f)) / w + 0.5, 0.0, 1.0) * min(1.0, halfWidth / (0.5 * w));
}
/**
 * Distance, in tiles, to a fan of hyphae growing out of a root: one strand every 1.1 tiles, leaning, that forks at
 * each of three distances from the root, some forks dying off. x runs along the root and y away from it.
 */
float hyphae(vec2 q, out float level) {
  float best = 9.0;
  level = 0.0;
  float width = 1.1;
  for (int k = 0; k < 3; k++) {
    float start = float(k) * 0.1;
    float j = floor(q.x / width);
    float parent = (floor(j * 0.5) + 0.5) * width * 2.0;
    float child = (j + 0.2 + 0.6 * hash12(vec2(j, float(k) + 50.0))) * width;
    float spread = k == 0 ? 1.0 : smoothstep(start, start + 0.14, q.y);
    float lean = (hash12(vec2(j, float(k) + 60.0)) - 0.5) * 1.2 * (q.y - start);
    float x = (k == 0 ? child : mix(parent, child, spread)) + lean;
    float alive = step(float(k) * 0.22, hash12(vec2(j, float(k) + 40.0))) * step(start, q.y);
    float dist = mix(9.0, abs(q.x - x), alive);
    if (dist < best) {
      best = dist;
      level = float(k);
    }
    width *= 0.5;
  }
  return best;
}
void main() {
  vec2 p = vLocal;
  float d = distanceAt(p);
  if (d > 0.45) discard;
  vec2 e = vec2(0.3, 0.0);
  vec4 cross = vec4(distanceAt(p + e.xy), distanceAt(p - e.xy), distanceAt(p + e.yx), distanceAt(p - e.yx));
  vec2 slope = vec2(cross.x - cross.y, cross.z - cross.w);
  vec2 n = normalize(slope + 1e-5);
  float up = smoothstep(0.55, 0.9, n.y);
  float down = smoothstep(0.55, 0.9, -n.y);
  float side = smoothstep(0.55, 0.9, abs(n.x));
  // The mean of the cross keeps straight faces where they are and rounds the corners: convex ones in, inner ones filled.
  float rounded = dot(cross, vec4(0.25));
  // Lumpy rock, flatter where Umbo stands and droopier underneath, never far past the collision edge.
  float shape = rounded - rockLumps(p, up, down);
  // A felt of mycelium on every top face, a little proud of the rock, wrapping over the corners.
  float matEdge = (vnoise(p * vec2(5.0, 2.0)) - 0.5) * 0.14;
  float matZone = distanceAt(p + vec2(0.0, 0.22)) + 0.03 + matEdge;
  float fibre = vnoise(p * vec2(34.0, 7.0));
  float matShape = max(rounded - 0.035 - 0.03 * fibre, -matZone);
  shape = min(shape, matShape);
  // Fungi grow on the faces but never on tops, where they would read as something to dodge: shelves on walls, cups and threads under ledges. "fungus" is how
  // much of the pixel is a glowing gill.
  float fungus = 0.0;
#ifdef DETAIL
  shape -= rockFineLumps(p, up);
  float v = p.y * 1.3;
  float row = floor(v);
  float by = (fract(v) - 0.5) / 1.3;
  float reach = 0.2 * (0.7 + 0.3 * hash12(vec2(row, 13.0)));
  float s = (by + 0.1) / 0.22;
  float shelf = d - reach * sqrt(max(0.0, 1.0 - s * s)) * (1.0 - 0.3 * s) + step(s, 0.0) + step(1.0, s) + (1.0 - side) + step(hash12(vec2(row, floor(p.x * 0.5) + 11.0)), 0.5);
  shape = min(shape, shelf);
  fungus = max(fungus, step(shelf, 0.0) * smoothstep(-0.06, 0.02, d) * (smoothstep(0.3, 0.0, s) * (0.6 + 0.4 * sin(d * 90.0)) + 0.2));
  float r = p.x * 2.6;
  float pick = hash12(vec2(floor(r), 7.0));
  float rx = (fract(r) - 0.5) / 2.6;
  float cup = length(vec2(rx / 0.14, (d + 0.03) / 0.12)) - 1.0 + (1.0 - down) + step(0.22, pick);
  shape = min(shape, cup * 0.05);
  fungus = max(fungus, step(cup, 0.0) * smoothstep(0.02, 0.09, d) * smoothstep(-0.25, 0.0, cup));
  float len = down * step(0.55, pick) * (0.12 + 0.2 * hash12(vec2(floor(r), 8.0)));
  float sway = sin(len * 4.0 + floor(r) * 2.0 + time * 0.8) * 0.02;
  float across = abs(rx + sway * d / max(len, 0.01)) - 0.008;
  float bead = length(vec2(rx + sway, d - len)) - 0.025;
  float hang = min(max(across, d - len), bead) + step(len, 0.05);
  shape = min(shape, hang);
  fungus = max(fungus, step(hang, 0.0) * (smoothstep(0.0, -0.015, bead) + 0.3 * clamp(d / max(len, 0.01), 0.0, 1.0)));
  // A fringe of mycelium hairs along every face, shorter on tops, their tips glowing faintly.
  vec2 tangent = vec2(-n.y, n.x);
  float hairAlong = dot(p, tangent) * 8.0;
  float hairLength = (0.025 + 0.09 * pow(hash12(vec2(floor(hairAlong), 21.0)), 3.0)) * (1.0 - 0.5 * up);
  float hair = max(abs(fract(hairAlong) - 0.5 + sin(d * 30.0 + floor(hairAlong)) * 0.15) / 8.0 - 0.006, d - hairLength);
  shape = min(shape, hair);
  fungus = max(fungus, step(hair, 0.0) * smoothstep(0.4, 1.0, d / hairLength) * 0.5);
#endif
  float aa = length(fwidth(p)) * 0.6;
  float alpha = 1.0 - smoothstep(-aa, aa, shape);
  if (alpha <= 0.0) discard;
  float depth = max(-shape, 0.0);
  float rockDepth = max(-d, 0.0);
  float h = vWorld.y;
  vec3 glow = glowAt(h);
  vec3 haze = hazeAt(h);
  float onMat = 1.0 - smoothstep(-aa, aa, matShape);
  vec3 body = base * (0.8 + 0.4 * vnoise(p * 0.55 + vec2(0.0, p.x * 0.3)));
  // Mycelium: fans of hyphae growing from every face into the rock, forking as they go deeper. Measured along
  // the face in world x or y, so the frame only jumps across a corner's diagonal, where they are hidden.
  // Roots of mycelium wander through the rock along its faces, and fans of hyphae fork off them on both sides.
  // "along" is world x on tops and bottoms and world y on walls (and deep inside, where the field is flat), so
  // the frame only jumps across a corner's diagonal, where the roots are hidden.
  float along = abs(slope.y) > abs(slope.x) + 0.01 ? p.x : p.y;
  vec2 rootQ = vec2(along * 0.55, rockDepth * 2.2 + vnoise(vec2(along * 0.4, 3.0)) * 1.6);
  float f = vnoise(rootQ + vec2(vnoise(p * 1.3) * 0.5, 0.0)) - 0.5;
  float px = max(fwidth(p.x), 1e-5);
  float fromRoot = f * px / max(length(vec2(dFdx(f), dFdy(f))), 1e-5);
  float level;
  float strand = hyphae(vec2(along * 1.2 + step(0.0, fromRoot) * 0.7, abs(fromRoot) - 0.01), level);
  float taper = (1.0 - level * 0.25) * (1.0 - smoothstep(0.12, 0.42, abs(fromRoot)));
  float vein = max(stroke(fromRoot, 0.022), stroke(strand, 0.018 * taper) * taper);
  float veinHalo = exp(-abs(fromRoot) * 14.0) + exp(-strand * 18.0) * taper * 0.4;
#ifdef DETAIL
  float bump = vnoise(p * 2.6 + vnoise(p * 0.9) * 0.7);
  body += haze * 0.05 * clamp(dFdy(bump) / max(fwidth(p.y), 1e-4) * 0.25, 0.0, 1.0);
#endif
  float inRock = smoothstep(0.03, 0.1, depth) * (1.0 - onMat) * (1.0 - smoothstep(0.1, 0.25, fwidth(along)));
  vein *= inRock;
  veinHalo *= inRock;
  float wake = 0.0;
  float flare = 0.0;
  for (int i = 0; i < ${MARKS}; i++) {
    if (i >= markRings) break;
    // A strong young mark, as x, y, age and strength: its glow, a ring running out from it, and a flare of the fungi near it.
    vec4 m = marks[i];
    vec2 off = vWorld - m.xy;
    float dist2 = dot(off, off);
    float age = m.z;
    float ring = exp(-pow(sqrt(dist2) - age * 4.0, 2.0) * 1.5) * exp(-age * 0.9);
    wake += m.w * exp(-age * 0.11) * smoothstep(0.0, 0.25, age + 0.05) * exp(-dist2 * 0.18) + ring * 1.5;
    flare += m.w * exp(-dist2 * 0.25) * exp(-age * 2.2);
  }
  // The rest, as x, y and faded glow, run up in height. A binary search finds the first within reach below, and the
  // first out of reach above ends the loop, so a pixel reads only the marks that can light it. firstInReach in
  // marks.ts is this search in TypeScript, under test; keep the two in step.
  int first = markRings;
  int past = markCount;
  for (int k = 0; k < ${SEARCH_STEPS}; k++) {
    if (first >= past) break;
    int mid = (first + past) / 2;
    if (marks[mid].y < vWorld.y - ${WAKE_REACH.toFixed(1)}) first = mid + 1;
    else past = mid;
  }
  for (int i = first; i < markCount; i++) {
    vec4 m = marks[i];
    if (m.y > vWorld.y + ${WAKE_REACH.toFixed(1)}) break;
    vec2 off = vWorld - m.xy;
    wake += m.z * exp(-dot(off, off) * 0.18);
  }
  float near = exp(-dot(vWorld - light.xy, vWorld - light.xy) * 0.25) * light.z;
  // A lantern lights the faces turned towards it and leaves the faces turned away dark. Half its old isotropic glow
  // still wakes the veins round it, so the world answers a lit lantern as it answers Umbo.
  float lamp = 0.0;
  for (int i = 0; i < ${LAMPS}; i++) {
    if (i >= lampCount) break;
    vec2 toLamp = lamps[i].xy - vWorld;
    float lampD2 = dot(toLamp, toLamp);
    if (lampD2 > 49.0) continue;
    near += exp(-lampD2 * 0.09) * lamps[i].z * 0.5;
    float facing = clamp(dot(n, toLamp) * inversesqrt(lampD2 + 1e-4) * 0.7 + 0.3, 0.0, 1.0);
    // Most of it pours straight down: a pool under the pods as wide as the lantern's cone where it lands.
    float spread = lampConeWidth(toLamp.y);
    float pool = exp(-toLamp.x * toLamp.x / (spread * spread)) * step(0.0, toLamp.y) / (1.0 + max(toLamp.y, 0.0) * 0.3);
    lamp += lamps[i].z * facing * (0.35 / (1.0 + lampD2 * 0.12) + pool * 1.2) * (1.0 - smoothstep(25.0, 49.0, lampD2));
  }
  wake = 1.0 - exp(-(wake * 0.45 + near * 0.6));
  float breathe = 0.85 + 0.15 * sin(time * 0.9 + p.x * 0.4 + p.y * 0.25);
  // Haze from above catches the top lips and the rounded upper edges; undersides take a little of the gills' light.
  float rim = exp(-depth * 16.0);
  float bevel = exp(-depth * 5.0);
  vec2 sporeCell = floor(p * 9.0);
  float spore = step(0.85, hash12(sporeCell)) * stroke(length(fract(p * 9.0) - 0.5) / 9.0, 0.012);
  vec3 felt = base * 1.4 + haze * (0.12 + 0.12 * fibre) + mix(haze, glow, 0.25) * 0.5 * exp(-depth * 20.0) + glow * (wake * fibre * 0.12 + spore * (0.35 * breathe + near * 0.5));
  vec3 color = mix(body, felt, onMat)
    + haze * (rim * (0.06 + 0.18 * up + wake * 0.2) + bevel * 0.05 * max(n.y, 0.0))
    + glow * down * exp(-depth * 14.0) * (0.3 * breathe + near * 0.4)
    + glow * vein * (0.1 + wake * 1.4)
    + glow * veinHalo * wake * 0.45
    + glow * fungus * (0.5 * breathe + flare * 1.6 + near * 0.8);
  // Only the surface takes the lamp's light, the felt and the lip, so the rock's body stays the darkest thing on screen.
  // The light is the band's glow, not the lantern's mint: mint stays on Umbo and the things Umbo can use.
  color += glow * lamp * (onMat * 0.6 + rim * 0.6 + bevel * 0.08);
  gl_FragColor = vec4(color, alpha * opacity);
}`;

/** Draws `area` of the column out of `field`. The quad's corners are world positions, so abutting areas share an edge exactly. */
function fieldMesh(field: Field, area: Rect, uniforms: SharedUniforms, quality: QualityProfile) {
  const texture = new DataTexture(field.data, field.width, field.height, RedFormat, UnsignedByteType);
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  const opacity = { value: 1 };
  const material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    defines: quality.terrainDetail ? { DETAIL: '' } : {},
    uniforms: {
      ...uniforms,
      field: { value: texture },
      fieldRect: { value: new Vector4(field.left, field.bottom, field.width / TEXELS_PER_TILE, field.height / TEXELS_PER_TILE) },
      base: { value: rgb(TERRAIN_COLOR) },
      opacity,
    },
    transparent: true,
    depthWrite: false,
  });
  const { left, right, bottom, top } = area;
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute([left, top, 0, right, top, 0, left, bottom, 0, right, bottom, 0], 3));
  geometry.setIndex([0, 2, 1, 2, 3, 1]);
  return { mesh: new Mesh(geometry, material), texture, opacity };
}

/**
 * Rebakes the texels of `field` that a change to the solids inside `rect` can reach, from `solids`. Says whether any
 * texel of the field lies in reach.
 */
function rebakeAround(field: Field, rect: Rect, solids: readonly Rect[]): boolean {
  const i0 = Math.max(0, Math.floor((rect.left - field.left) * TEXELS_PER_TILE) - RADIUS);
  const i1 = Math.min(field.width, Math.ceil((rect.right - field.left) * TEXELS_PER_TILE) + RADIUS);
  const j0 = Math.max(0, Math.floor((rect.bottom - field.bottom) * TEXELS_PER_TILE) - RADIUS);
  const j1 = Math.min(field.height, Math.ceil((rect.top - field.bottom) * TEXELS_PER_TILE) + RADIUS);
  if (i0 >= i1 || j0 >= j1) return false;
  const patch = bakeField(solids, field.left + i0 / TEXELS_PER_TILE, field.bottom + j0 / TEXELS_PER_TILE, i1 - i0, j1 - j0);
  for (let j = 0; j < patch.height; j++) {
    field.data.set(patch.data.subarray(j * patch.width, (j + 1) * patch.width), (j0 + j) * field.width + i0);
  }
  return true;
}

/** How far past a solid the shader can draw, in tiles: lumps and fungi stop 0.45 tiles out. */
const PIECE_MARGIN = 0.5;

/**
 * A solid that comes and goes, such as a crumbler or a Lumen ledge. Seated, it is in the terrain's own field, so it
 * draws exactly as a baked solid, joined to any rock it touches. Loose, the field around it is rebaked as if it had
 * never been there, and `mesh` draws it alone.
 */
export interface TerrainPiece {
  readonly rect: Rect;
  /**
   * The piece alone, shown while it is loose. Moving it moves its rock and pattern with it, and it is lit, woken and
   * coloured where it is now. The column's walls are not in its field, so it never carries a piece of wall away.
   */
  readonly mesh: Mesh;
  /** Seats the piece in the terrain or takes it out. Each change rebakes a few hundred texels around it. */
  seat(seated: boolean): void;
  /** Fades the loose mesh, from 0, gone, to 1. */
  setOpacity(opacity: number): void;
  /** Frees the loose mesh's field texture, material and geometry, and takes it out of the scene. */
  dispose(): void;
}

export interface Terrain {
  /** One mesh per strip of the column. */
  readonly strips: readonly Mesh[];
  /** One per rect `createTerrain` was given as a piece, in its order, each seated. */
  readonly pieces: readonly TerrainPiece[];
}

/**
 * The solids drawn as one organic silhouette: lumpy rock with mycelium veins, fungi on its faces, and the wake Umbo
 * leaves lighting both. One mesh per strip of the column, and three.js skips the strips the camera cannot see.
 * `pieces` are solids that come and go; they start seated.
 */
export function createTerrain(
  solids: readonly Rect[],
  pieces: readonly Rect[],
  height: number,
  columnHeight: number,
  uniforms: SharedUniforms,
  quality: QualityProfile,
): Terrain {
  const seated = new Set(pieces);
  const strips = terrainStrips([...solids, ...pieces], height, columnHeight).map((strip, k) => {
    const drawn = fieldMesh(strip.field, { left: 0, right: COLUMN_WIDTH, bottom: strip.bottom, top: strip.top }, uniforms, quality);
    drawn.mesh.name = `terrain-strip-${k}`;
    return { field: strip.field, ...drawn };
  });
  return {
    strips: strips.map(({ mesh }) => mesh),
    pieces: pieces.map((rect, k) => {
      const area = { left: rect.left - PIECE_MARGIN, right: rect.right + PIECE_MARGIN, bottom: rect.bottom - PIECE_MARGIN, top: rect.top + PIECE_MARGIN };
      const left = Math.floor((area.left - PAD) * TEXELS_PER_TILE);
      const bottom = Math.floor((area.bottom - PAD) * TEXELS_PER_TILE);
      const width = Math.ceil((area.right + PAD) * TEXELS_PER_TILE) - left;
      const height = Math.ceil((area.top + PAD) * TEXELS_PER_TILE) - bottom;
      const field = bakeField([rect], left / TEXELS_PER_TILE, bottom / TEXELS_PER_TILE, width, height, false);
      const { mesh, texture, opacity } = fieldMesh(field, area, uniforms, quality);
      mesh.name = `terrain-piece-${k}`;
      mesh.visible = false;
      return {
        rect,
        mesh,
        seat(on: boolean) {
          if (seated.has(rect) === on) return;
          if (on) seated.add(rect);
          else seated.delete(rect);
          mesh.visible = !on;
          const now = [...solids, ...seated];
          for (const strip of strips) if (rebakeAround(strip.field, rect, now)) strip.texture.needsUpdate = true;
        },
        setOpacity(value: number) {
          opacity.value = value;
        },
        dispose() {
          mesh.removeFromParent();
          mesh.geometry.dispose();
          mesh.material.dispose();
          texture.dispose();
        },
      };
    }),
  };
}
