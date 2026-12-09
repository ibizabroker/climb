import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Group, Mesh, PlaneGeometry, ShaderMaterial } from 'three';
import { UMBO } from '../art/umbo/spec';
import type { Pose } from '../rig/pose';
import type { HiddenPlatform } from '../level/entities';
import { PLAYER_BODY } from '../sim/player';
import type { RunState } from '../sim/run-types';
import { inLight, SHADOW_DELAY } from '../sim/shadow';
import type { Vec2 } from '../sim/types';
import type { World } from '../sim/world';
import { rgb } from './glsl';
import { createUmbo } from './umbo';
import type { UmboPalette } from './umbo-atlas';
import type { UmboLook } from './umbo-look';

export const SICK_RED = 0xff4d6d;
const BLACK = '#050106';
export const SHADOW_PALETTE: UmboPalette = { ...UMBO.palettes.ink, body: BLACK, shade: BLACK, shade2: BLACK, capTop: BLACK, capBot: BLACK, under: BLACK, spot: BLACK, light: BLACK, ink: '#ff4d6d' };
/** How far off the shadow is heard, in tiles. */
const EARSHOT = 6;
const DOTS = 12;
const BURST_SECONDS = 0.7;
/** How long the red takes to leave the shadow where it turns harmless, and to come back. */
const FADE_SECONDS = 0.25;
/** The halo and the dots of a shadow that cannot kill. */
const HARMLESS = rgb(0x5a6088);

const VERTEX = `
varying vec2 vAt;
void main() {
  vAt = uv * 2.0 - 1.0;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
export const HALO = `
uniform vec3 color;
varying vec2 vAt;
void main() {
  float r = length(vAt);
  gl_FragColor = vec4(color * 0.42 * smoothstep(1.0, 0.25, r), 0.0);
}`;
export const BURST = `
uniform vec3 color;
uniform float age;
varying vec2 vAt;
void main() {
  float ring = exp(-pow((length(vAt) - 0.15 - 0.7 * age) * 9.0, 2.0));
  gl_FragColor = vec4(color * ring * (1.0 - age) * 0.4, 0.0);
}`;
const flat = { transparent: true, premultipliedAlpha: true, depthTest: false, depthWrite: false } as const;
export const quad = (name: string, width: number, height: number, fragmentShader: string, uniforms: ShaderMaterial['uniforms']) => {
  const mesh = new Mesh(new PlaneGeometry(width, height), new ShaderMaterial({ vertexShader: VERTEX, fragmentShader, uniforms, ...flat }));
  mesh.name = name;
  mesh.frustumCulled = false;
  return mesh;
};

/** Dashes of mint round each ledge the shadow has not woken. */
function createAsleep(platforms: readonly HiddenPlatform[]) {
  const meshes = platforms.map(({ rect, index }) => {
    const width = rect.right - rect.left;
    const fragment = `
uniform vec3 color;
varying vec2 vAt;
void main() {
  vec2 p = vAt * vec2(${(width / 2).toFixed(2)}, 0.5);
  vec2 inset = vec2(${(width / 2).toFixed(2)}, 0.5) - abs(p);
  float line = 1.0 - smoothstep(0.05, 0.09, min(inset.x, inset.y));
  float along = inset.x < inset.y ? p.y : p.x;
  float dash = smoothstep(0.4, 0.5, abs(fract(along * 2.0) - 0.5) * 2.0);
  gl_FragColor = vec4(color * line * dash * 0.75, 0.35);
}`;
    const mesh = quad(`asleep-${index}`, width, 1, fragment, { color: { value: rgb(0x52ffc6) } });
    mesh.frustumCulled = true;
    mesh.position.set((rect.left + rect.right) / 2, (rect.bottom + rect.top) / 2, 0.003);
    return { mesh, index };
  });
  return { meshes: meshes.map(({ mesh }) => mesh), frame: (run: RunState) => meshes.forEach(({ mesh, index }) => (mesh.visible = !run.sick?.woken[index])) };
}

/** Dots along the path the shadow has yet to walk, so where Umbo has just been shows. */
function createDots(color: ShaderMaterial['uniforms'][string]) {
  const corners = new BufferAttribute(new Float32Array(DOTS * 12), 3).setUsage(DynamicDrawUsage);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', corners);
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(Array.from({ length: DOTS }, () => [0, 0, 1, 0, 1, 1, 0, 1]).flat()), 2));
  geometry.setIndex(Array.from({ length: DOTS }, (_, k) => [0, 1, 2, 0, 2, 3].map((v) => k * 4 + v)).flat());
  const fragmentShader = `
uniform vec3 color;
varying vec2 vAt;
void main() {
  float r = length(vAt);
  float dot = 1.0 - smoothstep(0.4, 0.55, r);
  float dark = 1.0 - smoothstep(0.6, 1.0, r);
  gl_FragColor = vec4(color * dot * 0.9, max(dot, dark * 0.6));
}`;
  const mesh = new Mesh(geometry, new ShaderMaterial({ vertexShader: VERTEX, fragmentShader, uniforms: { color }, ...flat }));
  mesh.name = 'path';
  mesh.frustumCulled = false;
  return {
    mesh,
    place(path: readonly Vec2[]) {
      for (let k = 0; k < DOTS; k++) {
        const at = path[(k + 1) * 11];
        const half = at ? 0.13 : 0;
        const x = at?.x ?? 0;
        const y = (at?.y ?? 0) + PLAYER_BODY.height / 2;
        corners.array.set([x - half, y - half, 0, x + half, y - half, 0, x + half, y + half, 0, x - half, y + half, 0], k * 12);
      }
      corners.needsUpdate = true;
    },
  };
}

/** How near the shadow is, 0 with none in earshot to 1 at Umbo. */
export function shadowNearness({ player, sick }: RunState): number {
  const at = sick?.path[0];
  return at && player.mode.kind !== 'dead' ? Math.max(0, 1 - Math.hypot(at.x - player.pos.x, at.y - player.pos.y) / EARSHOT) : 0;
}

/** The black Umbo, the path it has yet to walk, and the ledges it can wake. It glows red only where its touch kills. */
export function createShadow(world: World, look: UmboLook) {
  const red = rgb(SICK_RED);
  const color = { value: HARMLESS.clone() };
  const umbo = createUmbo(SHADOW_PALETTE, { ...look, rim: 0.0 });
  umbo.object.name = 'shadow-umbo';
  umbo.ready.catch((error: unknown) => console.error('climb: the shadow could not be drawn', error));
  const halo = quad('halo', 3.2, 3.2, HALO, { color });
  const age = { value: 1 };
  const burst = quad('burst', 3.6, 3.6, BURST, { color: { value: red }, age });
  const dots = createDots(color);
  const asleep = createAsleep(world.entities.hidden.filter(({ cracked }) => !cracked));
  const object = new Group();
  object.name = 'shadow';
  const loose = new Group();
  loose.name = 'loose';
  loose.add(dots.mesh, halo, umbo.object);
  object.add(...asleep.meshes, burst, loose);

  let poses: Pose[] = [];
  let burstAt = -1;
  let deadly = 0;
  let drawnAt = 0;
  return {
    object,
    loose,
    /** Reads one simulation step, after Umbo took `pose` for it. */
    step(before: RunState, run: RunState, pose: Pose, now: number) {
      const path = run.sick?.path ?? [];
      const torn = path.length > 0 && (before.sick?.path.length ?? 0) === 0;
      if (torn) {
        burstAt = now;
        deadly = 0;
        burst.position.set(before.player.pos.x, before.player.pos.y + 0.5, 0.006);
      }
      if (path === before.sick?.path) return;
      poses = path.length === 0 ? [] : torn ? path.map(() => pose) : [...poses, pose].slice(-path.length);
    },
    frame(before: RunState, run: RunState, alpha: number, now: number) {
      age.value = burstAt < 0 ? 1 : Math.min(1, (now - burstAt) / BURST_SECONDS);
      burst.visible = age.value < 1;
      asleep.frame(run);
      const to = run.sick?.path[0];
      const pose = poses[0];
      loose.visible = to !== undefined && pose !== undefined;
      if (!to || !pose || !run.sick) return;
      const from = before.sick?.path[0] ?? to;
      const x = from.x + (to.x - from.x) * alpha;
      const y = from.y + (to.y - from.y) * alpha;
      umbo.object.position.set(x, y, 0.009);
      halo.position.set(x, y + 0.6, 0.008);
      umbo.setPose(pose);
      dots.place(run.sick.path);
      const change = (now - drawnAt) / FADE_SECONDS;
      drawnAt = now;
      deadly = run.sick.path.length > SHADOW_DELAY && !inLight(run, world) ? Math.min(1, deadly + change) : Math.max(0, deadly - change);
      color.value.lerpVectors(HARMLESS, red, deadly).multiplyScalar(age.value);
    },
  };
}
