import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Mesh, ShaderMaterial } from 'three';
import { UMBO } from '../art/umbo/spec';
import type { HiddenPlatform } from '../level/entities';
import { isHiddenSolid } from '../sim/potions';
import { POTION_ENDING_STEPS, type ActivePotion, type RunState } from '../sim/run-types';
import { msToSteps } from '../sim/tuning';
import { rgb } from './glsl';
import type { TerrainPiece } from './terrain';

/** Seconds a ledge takes to appear, and to go once it is no longer solid. */
const FADE_IN = 0.25;
const FADE_OUT = 0.15;
/** An ending potion pulses three times a second, slow enough to read as a warning and not a flicker. */
const PULSE_STEPS = msToSteps(1000 / 3);
const PULSE_FLOOR = 0.2;

/** How bright a potion's signs draw, from `PULSE_FLOOR` to 1: steady until it is ending, then a pulse that starts at full. */
export function endingPulse(potion: ActivePotion): number {
  const into = POTION_ENDING_STEPS - potion.stepsLeft;
  if (into < 0) return 1;
  return PULSE_FLOOR + (1 - PULSE_FLOOR) * (0.5 + 0.5 * Math.cos((2 * Math.PI * into) / PULSE_STEPS));
}

/** How far the mint lip reaches past a ledge's ends and above and below its top, in tiles. */
const LIP_END = 0.1;
const LIP_UP = 0.12;
const LIP_DOWN = 0.18;

const LIP_VERTEX = `
attribute vec2 lip;
attribute float shown;
varying vec2 vLip;
varying float vShown;
varying float vX;
void main() {
  vLip = lip;
  vX = position.x;
  vShown = shown;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const LIP_FRAGMENT = `
uniform vec3 mint;
varying vec2 vLip;
varying float vShown;
varying float vX;
void main() {
  // Alpha 0 with premultiplied blending adds the colour as light. vLip.x runs 0 to 1 along the ledge's top and past its ends, vLip.y is tiles above the top.
  float ends = smoothstep(0.0, 0.04, vLip.x) * smoothstep(0.0, 0.04, 1.0 - vLip.x);
  float line = (1.0 - smoothstep(0.015, 0.05, abs(vLip.y))) * 0.4 + exp(-abs(vLip.y) * 28.0) * 0.25;
  // Brighter and dimmer along its length, so the lip reads as felt catching light and not as a ruled line.
  float beads = 0.65 + 0.35 * sin(vX * 9.0) * sin(vX * 3.7);
  gl_FragColor = vec4(mint * line * beads * ends * vShown, 0.0);
}`;

/** A faint mint lip along each ledge's top, so a ledge Lumen shows reads as Lumen's and not as plain rock. */
function createLips(platforms: readonly HiddenPlatform[]) {
  const positions: number[] = [];
  const lip: number[] = [];
  const index: number[] = [];
  platforms.forEach(({ rect }, k) => {
    const width = rect.right - rect.left + 2 * LIP_END;
    for (const [u, dy] of [[0, LIP_UP], [1, LIP_UP], [0, -LIP_DOWN], [1, -LIP_DOWN]] as const) {
      positions.push(rect.left - LIP_END + u * width, rect.top + dy, 0);
      lip.push(u, dy);
    }
    index.push(k * 4, k * 4 + 2, k * 4 + 1, k * 4 + 2, k * 4 + 3, k * 4 + 1);
  });
  const shown = new BufferAttribute(new Float32Array(platforms.length * 4), 1).setUsage(DynamicDrawUsage);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('lip', new BufferAttribute(new Float32Array(lip), 2));
  geometry.setAttribute('shown', shown);
  geometry.setIndex(index);
  const material = new ShaderMaterial({
    vertexShader: LIP_VERTEX,
    fragmentShader: LIP_FRAGMENT,
    uniforms: { mint: { value: rgb(Number.parseInt(UMBO.palettes.cap.spot.slice(1), 16)) } },
    transparent: true,
    premultipliedAlpha: true,
    depthTest: false,
    depthWrite: false,
  });
  const mesh = new Mesh(geometry, material);
  mesh.name = 'hidden-ledge-lips';
  mesh.position.z = 0.004;
  mesh.frustumCulled = false;
  mesh.visible = false;
  const show = (k: number, value: number): void => {
    if (shown.getX(k * 4) === value) return;
    for (let v = 0; v < 4; v++) shown.setX(k * 4 + v, value);
    shown.needsUpdate = true;
  };
  return { mesh, show };
}

export interface HiddenLedges {
  /** The ledges' loose meshes, to add to the gameplay scene. */
  readonly meshes: readonly Mesh[];
  /** Shows each ledge that is solid in `run` and hides the rest. Call once per rendered frame. */
  readonly frame: (run: RunState, now: number) => void;
}

/**
 * Lumen's ledges: gone until they are solid, faded in when Lumen shows them with a faint mint lip, pulsing through
 * its last 1.5 seconds.
 * A ledge shown in full and not pulsing is seated in the terrain, so it joins the rock it touches and costs no draw call.
 * `pieces` may hold other lanes' pieces; a ledge's piece is the one made from its rect.
 */
export function createHiddenLedges(platforms: readonly HiddenPlatform[], pieces: readonly TerrainPiece[]): HiddenLedges {
  const ledges = platforms.flatMap((platform) => {
    const piece = pieces.find(({ rect }) => rect === platform.rect);
    if (!piece) return [];
    piece.seat(false);
    piece.mesh.visible = false;
    piece.mesh.name = `hidden-ledge-${platform.index}`;
    return [{ platform, piece, shown: 0 }];
  });
  const lips = createLips(ledges.map(({ platform }) => platform));
  let last = 0;
  return {
    meshes: ledges.length > 0 ? [...ledges.map(({ piece }) => piece.mesh), lips.mesh] : [],
    frame(run, now) {
      const dt = last === 0 ? 0 : Math.min(0.05, now - last);
      last = now;
      const lumen = run.potion?.kind === 'lumen' ? run.potion : null;
      const pulse = lumen ? endingPulse(lumen) : 1;
      // The pulse touches 1 at each peak, and a ledge seated for that one frame would rebake the rock around it.
      const pulsing = lumen !== null && lumen.stepsLeft <= POTION_ENDING_STEPS;
      let lit = false;
      ledges.forEach((ledge, k) => {
        const solid = isHiddenSolid(run, ledge.platform);
        ledge.shown = solid ? Math.min(1, ledge.shown + dt / FADE_IN) : Math.max(0, ledge.shown - dt / FADE_OUT);
        const steady = solid && ledge.shown === 1 && !pulsing;
        ledge.piece.seat(steady);
        ledge.piece.mesh.visible = !steady && ledge.shown > 0;
        ledge.piece.setOpacity(ledge.shown * pulse);
        lips.show(k, ledge.shown * pulse);
        lit ||= ledge.shown > 0;
      });
      // The lips cost a draw call only while a ledge shows.
      lips.mesh.visible = lit;
    },
  };
}
