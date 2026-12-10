import { Color, OrthographicCamera, Scene, Vector3, type Mesh } from 'three';
import type { Power } from '../level/entities';
import { createAnimator, type Animator } from '../rig/animator';
import { PLAYER_BODY } from '../sim/player';
import type { Tuning } from '../sim/tuning';
import { STEP_HZ, type Player } from '../sim/types';
import type { BandSet } from './bands';
import { createDashTrail } from './dash-trail';
import { bandAt, type SharedUniforms } from './glsl';
import { createPlayerView } from './player-view';
import { DEMO_STAGES, demoFrame, type DemoFrame } from './power-demo';
import type { QualityProfile } from './quality';
import type { Inset, Stage } from './stage';
import { looseLedge } from './terrain';
import type { UmboPalette } from './umbo-atlas';
import type { UmboLook } from './umbo-look';

/** Steps the demo catches up at most in one frame, so a stalled tab does not fast-forward it. */
const MAX_STEPS = 8;
const CHEST = 0.45;
/** The backdrop is the sky where Umbo stands, dimmed so the rock's moss and Umbo stand out on it. */
const SKY_SHADE = 0.3;
const BLINK_SEED = 1;

export interface PowerStage {
  /** Starts `power`'s demo from its first step, with the stage coloured as the world is at `height`, in tiles. */
  readonly begin: (power: Power, height: number) => void;
  /** Plays the demo up to `now`, in milliseconds, and draws it into `rect` of the canvas. Says whether its key is down. */
  readonly draw: (now: number, rect: Inset) => boolean;
}

interface Lesson {
  readonly power: Power;
  readonly height: number;
  readonly animator: Animator;
  frame: DemoFrame;
  step: number;
  owed: number;
  at: number;
}

/**
 * The ability card's little stage: Umbo's own rig and dash trail on a ledge of the game's own rock, drawn by the
 * stage's renderer into the card's window. It has its own light, so the live climb's wake and lanterns stay out of it.
 */
export function createPowerStage(stage: Stage, bands: BandSet, palette: UmboPalette, look: UmboLook, tuning: Tuning, quality: QualityProfile): PowerStage {
  const scene = new Scene();
  scene.name = 'power-stage';
  const light = { value: new Vector3() };
  const uniforms: SharedUniforms = { ...stage.uniforms, light, lampCount: { value: 0 }, markCount: { value: 0 }, markRings: { value: 0 } };
  const view = createPlayerView(scene, PLAYER_BODY, palette, look);
  const trail = createDashTrail(view.umbo, palette.light);
  scene.add(trail.object);
  const floors = new Map<Power, Mesh>();
  const camera = new OrthographicCamera();
  camera.position.z = 10;
  const sky = new Vector3();
  const rim = new Vector3();
  const backdrop = new Color();
  let lesson: Lesson | null = null;

  const lifted = (player: Player, height: number): Player => ({ ...player, pos: { x: player.pos.x, y: player.pos.y + height } });

  function floorFor(power: Power): Mesh {
    const made = floors.get(power);
    if (made) return made;
    const { mesh } = looseLedge(DEMO_STAGES[power].floor, uniforms, quality);
    mesh.name = `floor-${power}`;
    scene.add(mesh);
    floors.set(power, mesh);
    return mesh;
  }

  return {
    begin(power, height) {
      for (const [shown, mesh] of floors) mesh.visible = shown === power;
      floorFor(power).position.y = height;
      const frame = demoFrame(power, 0);
      lesson = { power, height, animator: createAnimator(BLINK_SEED, frame.previous, tuning), frame, step: 0, owed: 0, at: performance.now() };
      view.umbo.setRimColor(bandAt(stage.uniforms.glowBand.value, height, bands, rim));
      const shade = bandAt(stage.uniforms.skyBand.value, height, bands, sky).multiplyScalar(SKY_SHADE);
      backdrop.setRGB(shade.x, shade.y, shade.z);
    },
    draw(now, rect) {
      const l = lesson;
      if (!l) return false;
      l.owed = Math.min(MAX_STEPS, l.owed + ((now - l.at) * STEP_HZ) / 1000);
      l.at = now;
      while (l.owed >= 1) {
        l.frame = demoFrame(l.power, l.step++);
        l.animator.step(l.frame.previous, l.frame.current, l.frame.input, tuning, l.frame.gliding);
        trail.step(lifted(l.frame.current, l.height));
        l.owed -= 1;
      }
      view.draw(lifted(l.frame.previous, l.height), lifted(l.frame.current, l.height), l.owed, l.animator.pose());
      const { x, y } = view.umbo.object.position;
      trail.draw(x, y, l.owed);
      light.value.set(x, y + CHEST, 1);

      const { left, right, bottom, top } = DEMO_STAGES[l.power].view;
      const tile = Math.min(rect.width / (right - left), rect.height / (top - bottom));
      const halfWidth = rect.width / tile / 2;
      const halfHeight = rect.height / tile / 2;
      camera.position.set((left + right) / 2, l.height + (bottom + top) / 2, camera.position.z);
      Object.assign(camera, { left: -halfWidth, right: halfWidth, bottom: -halfHeight, top: halfHeight });
      camera.updateProjectionMatrix();
      stage.drawInset(scene, camera, rect, backdrop);
      return l.frame.pressed;
    },
  };
}
