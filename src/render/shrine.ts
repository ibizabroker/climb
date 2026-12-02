import { Group, Mesh, PlaneGeometry, ShaderMaterial } from 'three';
import type { Power, Shrine } from '../level/entities';
import type { Powers } from '../sim/run-types';
import type { Rect } from '../sim/types';
import { rgb } from './glsl';

/** The fungus's quad, in tiles, with room around the cap for its halo to fade out. */
const WIDTH = 2.4;
const HEIGHT = 3.8;
/** Behind Umbo and its trail. */
const SHRINE_Z = -0.02;
const SPORE_Z = 0.03;
/** The spore's flight from the cap to Umbo's chest, then its bloom there, in seconds. */
const FLIGHT_S = 0.7;
const BLOOM_S = 0.45;
const CHEST = 0.55;
/** A taken shrine's glow closes on its ember with this time constant, in seconds. */
const DIM_S = 0.27;
const EMBER = 0.15;
const MINT = rgb(0x52ffc6);
const STALK = rgb(0x0d2628);
const CAP = rgb(0x24605c);
/**
 * The drawing, in tiles from the base. The stem tapers from `root` to `tip` half-widths over `taper` and ends at `top`,
 * under the bell, centred at `y`, which rises `rise` over its widest row and hangs `lip` under it. The sway bends both.
 */
const STEM = { root: 0.16, tip: 0.09, taper: 2.6, top: 2.55, edge: 0.02 };
const BELL = { y: 2.45, halfWidth: 0.72, rise: 0.62, lip: 0.12 };
const SWAY = { amplitude: 0.05, frequency: 1.7, phase: 0.6 };
const glsl = (v: number) => v.toFixed(3);
const swayAt = (y: number) => (SWAY.amplitude * Math.sin(y * SWAY.frequency + SWAY.phase) * y) / HEIGHT;
/** Rows a thousandth of a tile apart, enough to find the drawing's edges to well under a twentieth of a tile. */
const ROW = 0.001;

/** The power shrine's drawn shape in tiles from its base, the stem and the bell, which the sim's touch reach must match. */
export function drawnShrine(): Rect {
  const top = BELL.y + BELL.rise;
  let left = 0;
  let right = 0;
  for (let y = 0; y <= top; y += ROW) {
    const stem = y <= STEM.top ? STEM.root + (STEM.tip - STEM.root) * (y / STEM.taper) + STEM.edge : 0;
    const c = y - BELL.y;
    const k = c >= 0 ? c / BELL.rise : c / BELL.lip;
    const bell = c >= -BELL.lip && Math.abs(k) < 1 ? BELL.halfWidth * Math.sqrt(1 - k * k) : 0;
    const half = Math.max(stem, bell);
    left = Math.min(left, swayAt(y) - half);
    right = Math.max(right, swayAt(y) + half);
  }
  return { left, bottom: 0, right, top };
}

const QUAD_VERTEX = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

/**
 * A tall stalk, darker than the ledges' faces, under a bell cap whose gills and spots glow mint while the power is
 * waiting. `charge` falls from 1 to a dim ember once taken, so a spent shrine reads as spent.
 */
const SHRINE_FRAGMENT = `
uniform vec3 mint;
uniform vec3 stalk;
uniform vec3 cap;
uniform float charge;
uniform float time;
varying vec2 vUv;
void main() {
  vec2 p = vec2((vUv.x - 0.5) * ${WIDTH.toFixed(2)}, vUv.y * ${HEIGHT.toFixed(2)});
  float sway = ${glsl(SWAY.amplitude)} * sin(p.y * ${glsl(SWAY.frequency)} + ${glsl(SWAY.phase)}) * p.y / ${HEIGHT.toFixed(2)};
  float stalkHalf = mix(${glsl(STEM.root)}, ${glsl(STEM.tip)}, p.y / ${glsl(STEM.taper)});
  float stalkMask = smoothstep(${glsl(STEM.edge)}, 0.0, abs(p.x - sway) - stalkHalf) * step(p.y, ${glsl(STEM.top)});
  vec2 c = vec2(p.x - sway, p.y - ${glsl(BELL.y)});
  float bell = length(vec2(c.x / ${glsl(BELL.halfWidth)}, max(c.y, 0.0) / ${glsl(BELL.rise)} + min(c.y, 0.0) / ${glsl(BELL.lip)}));
  float capMask = smoothstep(1.0, 0.94, bell) * step(-${glsl(BELL.lip)}, c.y);
  float gills = capMask * smoothstep(0.1, -0.1, c.y);
  vec2 s1 = c - vec2(-0.28, 0.22);
  vec2 s2 = c - vec2(0.2, 0.36);
  vec2 s3 = c - vec2(0.02, 0.12);
  float spots = capMask * max(max(smoothstep(0.09, 0.05, length(s1)), smoothstep(0.07, 0.04, length(s2))), smoothstep(0.06, 0.03, length(s3)));
  float pulse = 0.75 + 0.25 * sin(time * 2.2);
  float lit = charge * pulse;
  float shape = max(stalkMask, capMask);
  float rim = capMask * smoothstep(0.8, 1.0, bell);
  vec3 body = mix(stalk, cap, capMask);
  body = mix(body, mint, clamp((gills * 0.9 + spots * 1.2 + rim * 0.7) * lit, 0.0, 1.0));
  body += mint * 0.25 * lit * stalkMask * smoothstep(1.2, 2.5, p.y);
  vec2 edge = min(vUv, 1.0 - vUv);
  float window = smoothstep(0.0, 0.2, min(edge.x, edge.y));
  float halo = lit * 0.55 * exp(-length(c * vec2(1.0, 1.3)) * 1.7) * (1.0 - shape) * window;
  float alpha = shape + halo;
  gl_FragColor = vec4(body * shape + mint * halo, alpha);
}`;

const SPORE_FRAGMENT = `
uniform vec3 mint;
uniform float opacity;
uniform float ring;
varying vec2 vUv;
void main() {
  float r = length(vUv - 0.5) * 2.0;
  float core = smoothstep(0.35, 0.0, r);
  float band = ring > 0.0 ? smoothstep(0.12, 0.0, abs(r - ring)) * (1.0 - ring) : 0.0;
  float alpha = (core + band) * opacity;
  gl_FragColor = vec4(mint * alpha, alpha);
}`;

const quadMaterial = (fragmentShader: string, uniforms: Record<string, { value: unknown }>) =>
  new ShaderMaterial({ vertexShader: QUAD_VERTEX, fragmentShader, uniforms, transparent: true, premultipliedAlpha: true, depthWrite: false });

export interface Shrines {
  readonly object: Group;
  /** Draws the shrines for `powers`, flying a spore from a shrine whose power was just taken to Umbo's feet at `x`, `y`. */
  readonly frame: (powers: Powers, x: number, y: number, now: number) => void;
  /** The next frame draws each shrine as its power stands, with no fade and no spore, for a run just placed. */
  readonly snap: () => void;
}

interface Flight {
  readonly from: { readonly x: number; readonly y: number };
  readonly at: number;
}

/** Each power shrine of the level as a tall glowing fungus. Taking it sends a spore into Umbo and dims it. */
export function createShrines(shrines: readonly Shrine[]): Shrines {
  const object = new Group();
  object.name = 'shrines';
  const powerShrines = shrines.flatMap((shrine) => (shrine.kind === 'power' ? [shrine] : []));
  const geometry = new PlaneGeometry(WIDTH, HEIGHT).translate(0, HEIGHT / 2, 0);
  const views = powerShrines.map((shrine, i) => {
    const material = quadMaterial(SHRINE_FRAGMENT, {
      mint: { value: MINT },
      stalk: { value: STALK },
      cap: { value: CAP },
      charge: { value: 1 },
      time: { value: 0 },
    });
    const mesh = new Mesh(geometry, material);
    mesh.name = `shrine-${i}`;
    mesh.position.set(shrine.base.x, shrine.base.y, SHRINE_Z);
    object.add(mesh);
    return { shrine, material };
  });

  const sporeMaterial = quadMaterial(SPORE_FRAGMENT, { mint: { value: MINT }, opacity: { value: 0 }, ring: { value: 0 } });
  const spore = new Mesh(new PlaneGeometry(0.9, 0.9), sporeMaterial);
  spore.name = 'spore';
  spore.visible = false;
  object.add(spore);

  let last: Powers | null = null;
  let lastNow = 0;
  let flight: Flight | null = null;

  const taken = (power: Power, powers: Powers | null) => powers?.[power] ?? false;

  return {
    object,
    snap() {
      last = null;
      flight = null;
    },
    frame(powers, x, y, now) {
      const keep = last ? Math.exp(-Math.max(0, now - lastNow) / DIM_S) : 0;
      for (const { shrine, material } of views) {
        const has = taken(shrine.power, powers);
        if (last && has && !taken(shrine.power, last)) flight = { from: { x: shrine.base.x, y: shrine.base.y + 2.7 }, at: now };
        const uniforms = material.uniforms;
        if (uniforms.time) uniforms.time.value = now;
        const target = has ? EMBER : 1;
        if (uniforms.charge) uniforms.charge.value = target + (uniforms.charge.value - target) * keep;
      }
      last = powers;
      lastNow = now;
      const t = flight ? now - flight.at : Infinity;
      spore.visible = flight !== null && t < FLIGHT_S + BLOOM_S;
      if (!flight || !spore.visible) return;
      const u = sporeMaterial.uniforms;
      const to = { x, y: y + CHEST };
      if (t < FLIGHT_S) {
        const k = t / FLIGHT_S;
        const ease = k * k * (3 - 2 * k);
        const arc = Math.sin(Math.PI * k) * 1.2;
        spore.position.set(flight.from.x + (to.x - flight.from.x) * ease, flight.from.y + (to.y - flight.from.y) * ease + arc, SPORE_Z);
        spore.scale.setScalar(0.6);
        if (u.opacity) u.opacity.value = 1;
        if (u.ring) u.ring.value = 0;
        return;
      }
      const bloom = (t - FLIGHT_S) / BLOOM_S;
      spore.position.set(to.x, to.y, SPORE_Z);
      spore.scale.setScalar(1 + 2 * bloom);
      if (u.opacity) u.opacity.value = 1 - bloom;
      if (u.ring) u.ring.value = 0.2 + 0.8 * bloom;
    },
  };
}
