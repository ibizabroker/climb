import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Group, Mesh, ShaderMaterial } from 'three';
import { UMBO } from '../art/umbo/spec';
import { STEP_HZ, STEP_SECONDS, type Player, type Vec2 } from '../sim/types';
import { rgb } from './glsl';
import type { Umbo } from './umbo';

const D = UMBO.motion.dash;
const TILE = 1 / UMBO.unitsPerTile;
/** Steps back to each afterimage, as the sheet samples them. */
const GHOST_STEPS = Array.from({ length: D.ghosts }, (_, i) => Math.round(((i + 1) * D.ghostEveryMs * STEP_HZ) / 1000));
const HISTORY = (GHOST_STEPS.at(-1) ?? 0) + 2;
const GLOW_FADE_PER_STEP = STEP_SECONDS / (D.fadeMs / 1000);
/** Below and behind Umbo, which draws at z 0.01. */
const TRAIL_Z = 0.005;

export interface TrailPoint {
  readonly x: number;
  readonly y: number;
  /** 1 while dashing, fading to 0 over the sheet's fade time after. */
  readonly glow: number;
}

export interface Afterimage {
  /** Offset from Umbo's drawn feet, in tiles. */
  readonly dx: number;
  readonly dy: number;
  readonly opacity: number;
}

/**
 * The afterimages for a frame drawn `alpha` of the way from the step before the newest to the newest. `history`
 * holds the newest step first. Each is where Umbo was every `ghostEveryMs`, fainter the older it is, as the sheet draws them.
 */
export function afterimages(history: readonly TrailPoint[], alpha: number): { readonly glow: number; readonly images: Afterimage[] } {
  const at = (back: number): TrailPoint => {
    const newer = history[Math.min(back, history.length - 1)]!;
    const older = history[Math.min(back + 1, history.length - 1)]!;
    return { x: older.x + (newer.x - older.x) * alpha, y: older.y + (newer.y - older.y) * alpha, glow: older.glow + (newer.glow - older.glow) * alpha };
  };
  const now = at(0);
  if (now.glow <= 0) return { glow: 0, images: [] };
  const images = GHOST_STEPS.map((back, i) => {
    const past = at(back);
    return { dx: past.x - now.x, dy: past.y - now.y, opacity: 0.5 * now.glow * (1 - (i + 1) / (D.ghosts + 1)) * past.glow };
  });
  return { glow: now.glow, images };
}

const RIBBON_VERTEX = `
attribute float fade;
varying float vFade;
void main() {
  vFade = fade;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const RIBBON_FRAGMENT = `
uniform vec3 color;
uniform float opacity;
varying float vFade;
void main() {
  float alpha = opacity * vFade;
  gl_FragColor = vec4(color * alpha, alpha);
}`;

export interface DashTrail {
  readonly object: Group;
  /** Reads one simulation step. */
  readonly step: (player: Player) => void;
  /** Places the afterimages and the light ribbon behind Umbo, drawn at `x`, `y`, for a frame `alpha` past the last step. */
  readonly draw: (x: number, y: number, alpha: number) => void;
}

/** Five fading afterimages of Umbo in its light colour and a ribbon of light from its chest back to the last of them. */
export function createDashTrail(umbo: Umbo, lightHex: string): DashTrail {
  const light = rgb(Number.parseInt(lightHex.slice(1), 16));
  const object = new Group();
  object.name = 'dash-trail';
  const ghosts = GHOST_STEPS.map((_, i) => {
    const ghost = umbo.silhouette(light);
    ghost.mesh.name = `ghost-${i}`;
    object.add(ghost.mesh);
    return ghost;
  });

  const corners = new BufferAttribute(new Float32Array(12), 3).setUsage(DynamicDrawUsage);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', corners);
  geometry.setAttribute('fade', new BufferAttribute(new Float32Array([1, 0, 0, 1]), 1));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const ribbonMaterial = new ShaderMaterial({
    vertexShader: RIBBON_VERTEX,
    fragmentShader: RIBBON_FRAGMENT,
    uniforms: { color: { value: light }, opacity: { value: 0 } },
    transparent: true,
    premultipliedAlpha: true,
    depthWrite: false,
  });
  const ribbon = new Mesh(geometry, ribbonMaterial);
  ribbon.name = 'ribbon';
  ribbon.frustumCulled = false;
  object.add(ribbon);

  const history: TrailPoint[] = [];
  /** The way the dash goes, and the ribbon's width across it. */
  let ahead: Vec2 = { x: 1, y: 0 };
  let across: Vec2 = { x: 0, y: 1 };

  return {
    object,
    step(player) {
      const newest = history[0];
      const { mode } = player;
      const dashing = mode.kind === 'dash';
      if (dashing) {
        ahead = mode.aim ?? { x: mode.side, y: 0 };
        across = mode.aim ? { x: -mode.aim.y, y: mode.aim.x } : { x: 0, y: 1 };
      }
      const glow = dashing ? 1 : Math.max(0, (newest?.glow ?? 0) - GLOW_FADE_PER_STEP);
      history.unshift({ x: player.pos.x, y: player.pos.y, glow });
      if (history.length > HISTORY) history.length = HISTORY;
    },
    draw(x, y, alpha) {
      const { glow, images } = history.length > 0 ? afterimages(history, alpha) : { glow: 0, images: [] };
      object.visible = glow > 0;
      if (!object.visible) return;
      object.position.set(x, y, TRAIL_Z);
      images.forEach(({ dx, dy, opacity }, i) => {
        ghosts[i]?.mesh.position.set(dx, dy, 0);
        ghosts[i]?.setOpacity(opacity);
      });
      const last = images.at(-1)!;
      // The sheet's ribbon, from 10 units either side of the chest to 3 either side of the last afterimage, in tiles with y up.
      const head = (side: number) => [(3 * ahead.x + side * across.x) * TILE, (20 + 3 * ahead.y + side * across.y) * TILE, 0];
      const tail = (side: number) => [last.dx + side * across.x * TILE, last.dy + (23 + side * across.y) * TILE, 0];
      corners.array.set([...head(10), ...tail(3), ...tail(-3), ...head(-10)]);
      corners.needsUpdate = true;
      const uniform = ribbonMaterial.uniforms.opacity;
      if (uniform) uniform.value = 0.28 * glow;
    },
  };
}
