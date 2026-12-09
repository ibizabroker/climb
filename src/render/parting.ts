import { castAt, gone, heroFacing, heroFeels, LATE, PART, sickness, stepHero, stepShade } from '../game/parting';
import { bump, ease, standing, type Scene } from '../game/scene';
import { PARTING_SOUNDS } from '../audio/scenes';
import { createAnimator, type Animator } from '../rig/animator';
import { DEFAULT_TUNING } from '../sim/tuning';
import { IDLE_FRAME, STEP_SECONDS, type Player, type Side, type Vec2 } from '../sim/types';
import type { World } from '../sim/world';
import { BANDS_GLSL, bandUniforms, rgb } from './glsl';
import { COLUMN_WIDTH } from './layout';
import type { Shade } from './shade';
import { BURST, quad, SICK_RED } from './shadow';
import type { Stage } from './stage';
import type { Umbo } from './umbo';

/** The camera's distance, on a screen the column fills and on a wide one. Play is at 1. */
const ZOOM = { near: 0.36, wide: 0.23 } as const;
/** How far past the gate it looks, so the gate stands to one side. */
const ASIDE = { near: 1.8, wide: 3 } as const;
/** The light's quad, in tiles: this far out from the gate either way, up, and down into the rock. */
const REACH = { out: 8, up: 6, down: 2 } as const;

// The gate's light over the ledge and down into its rock. What stands in it at `blocked` leaves the air behind it dark.
const LIGHT = `
uniform float open;
uniform float red;
uniform float side;
uniform float blocked;
uniform float shade;
uniform float height;
uniform vec3 sick;
uniform float time;
varying vec2 vAt;
${BANDS_GLSL}
void main() {
  vec2 p = vec2(vAt.x * ${REACH.out.toFixed(1)} * side, mix(${(-REACH.down).toFixed(1)}, ${REACH.up.toFixed(1)}, vAt.y * 0.5 + 0.5));
  vec2 lamp = vec2(0.0, 1.5);
  float r = length((p - lamp) * vec2(0.8, 1.0));
  float toward = smoothstep(-1.5, 1.2, p.x);
  float turn = atan(p.y - lamp.y, max(p.x, 0.001));
  float rays = 0.8 + smoothstep(0.3, 1.6, p.x) * (0.12 * sin(turn * 17.0 + time * 0.5) + 0.08 * sin(turn * 41.0 - time * 0.8));
  float air = 0.62 * exp(-r * 0.42) * rays * toward;
  float at = mix(lamp.y, p.y, blocked / max(p.x, blocked));
  float behind = smoothstep(blocked, blocked + 0.5, p.x) * smoothstep(1.35, 0.95, at);
  float rock = p.y < 0.0 ? exp(p.y * 3.2) * 0.8 : 1.0;
  float edge = smoothstep(1.0, 0.6, abs(vAt.x)) * smoothstep(1.0, 0.5, vAt.y);
  vec3 color = mix(glowAt(height), sick, red);
  gl_FragColor = vec4(color * air * rock * edge * open * (1.0 - 0.85 * behind * shade), 0.0);
}`;

/** The scene at the gate below a sick world: its light tears Umbo's shadow off him, and it follows him through. */
export function createParting(gate: Vec2, world: World, stage: Stage, umbo: Umbo, shade: Shade): Scene {
  const ledge = world.solids.find(({ left, right, top }) => top === gate.y && left < gate.x && right > gate.x);
  const side: Side = ledge && gate.x - Math.max(1, ledge.left) > Math.min(COLUMN_WIDTH - 1, ledge.right) - gate.x ? -1 : 1;
  const cast = castAt(gate, side);
  /** The shadow lies to just short of the ledge's end. */
  const length = ledge ? Math.min(2.6, Math.abs((side === 1 ? ledge.right : ledge.left) - cast.x) - 0.1) : 2;

  const uniforms = { open: { value: 0 }, red: { value: 0 }, side: { value: side }, blocked: { value: Math.abs(cast.x - gate.x) }, shade: { value: 1 }, height: { value: gate.y }, sick: { value: rgb(SICK_RED) }, time: stage.uniforms.time };
  const light = quad('parting-light', 2 * REACH.out, REACH.up + REACH.down, LIGHT, { ...uniforms, ...bandUniforms(stage.uniforms) });
  light.position.set(gate.x, gate.y + (REACH.up - REACH.down) / 2, 0.004);
  const age = { value: 1 };
  const tear = quad('parting-tear', 5, 5, BURST, { color: { value: rgb(SICK_RED).multiplyScalar(0.6) }, age });
  tear.position.set(cast.x, cast.y + 0.3, 0.006);
  stage.scene.add(light, tear);

  interface Playing {
    steps: number;
    hero: Player;
    readonly heroMoves: Animator;
    heroIn: number | null;
    shade: Player;
    readonly shadeMoves: Animator;
    shadeIn: number | null;
  }
  let playing: Playing | null = null;
  const hide = () => {
    light.visible = tear.visible = false;
    shade.draw(null);
    stage.setShow(null);
    umbo.setSick(0);
    umbo.setSpark(0);
    umbo.setOpacity(1);
    umbo.object.scale.setScalar(1);
  };
  hide();
  const time = () => (playing ? playing.steps * STEP_SECONDS : null);

  function drawShade({ shade: { pos }, shadeMoves, shadeIn }: Playing, t: number): void {
    const pose = shadeMoves.pose();
    const down = 1 - ease(PART.rise, PART.up, t) - 0.06 * bump(PART.up - 0.1, PART.up + 0.2, t) + 0.05 * bump(PART.rise - 0.3, PART.rise, t);
    const open = ease(PART.eye, PART.eye + 0.12, t);
    const into = gone(shadeIn, t);
    shade.draw({
      at: pos,
      pose: { ...pose, eye: { ...pose.eye, open: t < PART.up + 0.3 ? open : pose.eye.open } },
      opacity: ease(PART.light + 0.2, PART.back + 0.5, t) * (1 - into),
      glow: open * (0.4 + 0.6 * ease(PART.rise, PART.up, t)),
      lying: { down, side, length: 0.8 + (length - 0.8) * ease(PART.light + 0.2, PART.tear - 0.2, t) },
    });
  }

}
