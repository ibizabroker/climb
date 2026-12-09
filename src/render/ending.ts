import { Mesh, PlaneGeometry, ShaderMaterial, Vector2 } from 'three';
import { UMBO } from '../art/umbo/spec';
import { ENDING_SOUNDS } from '../audio/scenes';
import { BEAT, createTrail, sideOf, type Entrance } from '../game/ending';
import { bump, ease, standing, stepTo, type Scene } from '../game/scene';
import { A_FLOOR } from '../level/biome-1/a-floor';
import type { Animator } from '../rig/animator';
import { createAnimator } from '../rig/animator';
import type { Pose } from '../rig/pose';
import { apply, capMap } from '../rig/transforms';
import { DEFAULT_TUNING } from '../sim/tuning';
import { IDLE_FRAME, STEP_SECONDS, type Player, type Side, type Vec2 } from '../sim/types';
import { worldOf, type World } from '../sim/world';
import { BIOME_1_BANDS, BIOME_2_BANDS, type BandSet } from './bands';
import { createCrown } from './crown';
import { createGiant, createSplit, giantUniforms } from './giant';
import { rgb } from './glsl';
import { COLUMN_WIDTH } from './layout';
import type { QualityProfile } from './quality';
import type { Shade } from './shade';
import { quad, SICK_RED } from './shadow';
import { ACTOR_LAYER, type Stage } from './stage';
import { createTerrain } from './terrain';
import { createUmbo, type Umbo } from './umbo';
import type { UmboPalette } from './umbo-atlas';
import type { UmboLook } from './umbo-look';
import { createWake } from './wake';
import { PLAYER_BODY } from '../sim/player';

const MINT = 0x52ffc6;
/** How far the camera falls back down the climb, in tiles: four stretches of colour, one for each part of it. */
const FALL = 330;
/** Rows of the game's first screen the last shot needs, under the tallest phone view. */
const FIRST_SCREEN = 50;
/** The camera's distance for the meeting, on a screen the column fills and on a wide one, for the giant, and for the sprout. Play is at 1. */
const ZOOM = { near: 0.4, nearWide: 0.27, far: 2.15, sprout: 0.31 } as const;
const SPROUT_SCALE = 0.6;
const STEP_IN_SPEED = 2.6;
/** How near the shadow comes before they wait. */
const ARMS_LENGTH = 1.15;

/** The climb backwards: the veil's violet, honey, rose, then exactly the colours of the game's first screen. */
function fallBands(): BandSet {
  const violet = { sky: 0x352f66, haze: 0x7b6fcb, glow: 0xc9b8ff, mist: 0x5a52a0 };
  const of = (role: keyof typeof violet) => [BIOME_1_BANDS.colors[role][0], BIOME_2_BANDS.colors[role][1], BIOME_2_BANDS.colors[role][2], violet[role]] as const;
  return {
    colors: { sky: of('sky'), haze: of('haze'), glow: of('glow'), mist: of('mist') },
    edges: [{ at: 92, half: 18 }, { at: 168, half: 16 }, { at: 240, half: 16 }],
    aurora: null,
  };
}

const RIPPLE = `
uniform vec3 color;
uniform float age;
varying vec2 vAt;
void main() {
  float r = length(vAt);
  float at = 0.06 + 0.8 * (1.0 - (1.0 - age) * (1.0 - age));
  float ring = 0.5 * exp(-pow((r - at) * (r > at ? 22.0 : 9.0), 2.0)) + 0.5 * exp(-r * r * 30.0) * (1.0 - age);
  gl_FragColor = vec4(color * ring * (1.0 - age) * (1.0 - age) * smoothstep(1.0, 0.8, r), 0.0);
}`;

// Ivory light runs out from the crown through the rock, along ribs that fan down from it.
const ribsGlsl = (half: number, depth: number) => `
uniform float run;
uniform float fade;
uniform float from;
varying vec2 vAt;
void main() {
  vec2 p = vec2(vAt.x * ${half.toFixed(2)} - from, (vAt.y - 1.0) * ${(depth / 2).toFixed(2)} - 0.25);
  float r = length(p);
  float turn = atan(p.x, -p.y);
  float line = abs(fract(turn * 5.4) - 0.5) / 5.4 * r;
  float rib = smoothstep(0.075, 0.02, line) + 0.25 * exp(-line * 9.0);
  float lit = smoothstep(run * 17.0, run * 17.0 - 2.5, r) * exp(-r * 0.11) * smoothstep(0.0, 0.35, -p.y - 0.2);
  gl_FragColor = vec4(vec3(1.0, 0.9, 0.74) * rib * lit * fade, 0.0);
}`;

// One mint spore falls with the camera, a few pale ones round it. `rush` draws them out into streaks.
const SPORES = `
uniform vec3 mint;
uniform vec2 at;
uniform vec2 look;
uniform vec2 extent;
uniform float rush;
uniform float shown;
uniform float time;
varying vec2 vAt;
float hash(float n) { return fract(sin(n * 91.7) * 4375.5); }
float streak(vec2 p, float size) {
  float tail = clamp(p.y / (0.01 + rush * 2.4), 0.0, 1.0);
  p.y -= clamp(p.y, 0.0, rush * 2.4);
  size *= 1.0 - 0.75 * tail;
  return exp(-dot(p, p) / (size * size)) * (1.0 - 0.8 * tail);
}
void main() {
  vec2 p = look + vAt * extent;
  vec3 color = vec3(0.0);
  for (int i = 0; i < 18; i++) {
    float k = float(i);
    float speed = 0.06 + 0.2 * hash(k + 3.0);
    vec2 s = vec2((hash(k) * 2.0 - 1.0) * extent.x + sin(time * 0.8 + k) * 0.7, (fract(hash(k + 9.0) + time * speed) * 2.4 - 1.2) * extent.y);
    color += vec3(1.0, 0.9, 0.74) * 0.55 * streak(p - look - s, 0.07 + 0.07 * hash(k + 5.0));
  }
  vec2 d = p - at;
  float r = length(d);
  color += mint * (1.5 * streak(d, 0.3) + 0.4 * exp(-r * 1.1) + 0.8 * exp(-d.x * d.x * 22.0) * exp(-max(d.y, 0.0) / (0.4 + 2.6 * rush)) * step(0.0, d.y) * (0.25 + rush));
  color += vec3(0.6) * exp(-r * r * 60.0);
  gl_FragColor = vec4(color * shown, 0.0);
}`;

