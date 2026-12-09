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

/** The last picture's place: the game's first screen, under scenery tall enough to fall through. */
function createFirstLedge(stage: Stage, quality: QualityProfile, palette: UmboPalette, look: UmboLook) {
  const floor = worldOf(A_FLOOR);
  const wake = createWake(PLAYER_BODY);
  const place = stage.createPlace(FALL, fallBands(), wake.marks.value);
  const solids = floor.solids.filter(({ bottom }) => bottom < FIRST_SCREEN);
  place.play.add(...createTerrain(solids, [], FIRST_SCREEN, FIRST_SCREEN, place.uniforms, quality).strips);
  const sprout = createUmbo(palette, look);
  sprout.ready.catch((error: unknown) => console.error('climb: the sprout could not be drawn', error));
  sprout.object.name = 'sprout';
  // The rock draws over it, so it comes up out of the ledge.
  sprout.object.renderOrder = -1;
  sprout.setRimColor(rgb(BIOME_1_BANDS.colors.glow[0]));
  place.play.add(sprout.object);
  return { place, sprout, wake, ledge: floor.spawn };
}

export function createEnding(crownAt: Vec2, world: World, stage: Stage, umbo: Umbo, quality: QualityProfile, palette: UmboPalette, look: UmboLook, shade: Shade): Scene {
  const trail = createTrail(crownAt);
  const crown = createCrown(stage.uniforms.time);
  const { place, sprout, wake, ledge } = createFirstLedge(stage, quality, palette, look);
  const rippleColor = { value: rgb(MINT) };
  const rippleAge = { value: 1 };
  const ripple = quad('ripple', 9, 9, RIPPLE, { color: rippleColor, age: rippleAge });

  const under = world.solids.find(({ left, right, top }) => top === crownAt.y && left < crownAt.x && right > crownAt.x);
  const rock = under ? { ...under, left: Math.max(1, under.left), right: Math.min(COLUMN_WIDTH - 1, under.right) } : { left: crownAt.x - 1, right: crownAt.x + 1, top: crownAt.y, bottom: crownAt.y - 1 };
  const deep = Math.min(9, rock.top - rock.bottom);
  const run = { value: 0 };
  const fade = { value: 0 };
  const middle = (rock.left + rock.right) / 2;
  const half = (rock.right - rock.left) / 2;
  const ribs = quad('ribs', 2 * half, deep, ribsGlsl(half, deep), { run, fade, from: { value: crownAt.x - middle } });
  ribs.position.set(middle, rock.top - deep / 2, 0.002);

  for (const actor of [shade.body, umbo.object]) actor.layers.enable(ACTOR_LAYER);
  const extras = [ribs, ripple];
  stage.scene.add(...crown.objects, ...extras);

  const giant = giantUniforms();
  giant.peak.value.set(crownAt.x, crownAt.y);
  const split = createSplit(giant);
  stage.behind.add(split);
  const giantMesh = createGiant(giant);
  const spores = { mint: { value: rgb(MINT) }, at: { value: new Vector2() }, look: giant.look, extent: giant.extent, rush: { value: 0 }, shown: { value: 0 }, time: giant.time };
  const sporeMesh = new Mesh(
    new PlaneGeometry(1, 1),
    new ShaderMaterial({
      vertexShader: 'varying vec2 vAt; void main() { vAt = position.xy * 2.0; gl_Position = vec4(vAt, 0.0, 1.0); }',
      fragmentShader: SPORES,
      uniforms: spores,
      transparent: true,
      premultipliedAlpha: true,
      depthTest: false,
      depthWrite: false,
    }),
  );
  sporeMesh.name = 'spores';
  sporeMesh.frustumCulled = false;
  stage.over.add(giantMesh, sporeMesh);

  interface Playing {
    steps: number;
    readonly entrance: Entrance;
    readonly side: Side;
    readonly sick: boolean;
    hero: Player;
    readonly heroMoves: Animator;
    shade: Player;
    readonly shadeMoves: Animator;
    shadePose: Pose;
    landed: boolean;
  }
  let scene: Playing | null = null;
  const sproutMoves = createAnimator(3, standing(ledge), DEFAULT_TUNING);

  const hide = () => {
    for (const object of extras) object.visible = false;
    shade.draw(null);
    stage.setShow(null);
  };
  hide();

  /** Umbo drops to the ledge if he came by air, steps into the middle of the ring, and turns to what follows him. */
  function stepHero(s: Playing, t: number): void {
    const next = stepTo(s.hero, crownAt, STEP_IN_SPEED);
    const move = t >= BEAT.turn ? s.side : (Math.sign(next.vel.x) as -1 | 0 | 1);
    s.heroMoves.step(s.hero, next, { ...IDLE_FRAME, move }, DEFAULT_TUNING);
    s.hero = next;
  }

  /** The shadow climbs up Umbo's own way, stands, walks to arm's length, and steps into him. */
  function stepShade(s: Playing, t: number): void {
    const { climb, stand } = s.entrance;
    const index = Math.max(0, Math.floor((t - BEAT.climb) / STEP_SECONDS));
    const onWay = climb[index];
    const near = crownAt.x + s.side * Math.min(ARMS_LENGTH, Math.abs(stand - crownAt.x));
    const walked = stand + (near - stand) * walk(t);
    const x = onWay ? onWay.pos.x : walked + (crownAt.x - walked) * ease(BEAT.embrace, BEAT.dark, t);
    const next = standing({ x, y: crownAt.y }, (x - s.shade.pos.x) / STEP_SECONDS);
    const moving = onWay || index === climb.length ? standing({ x, y: crownAt.y }) : next;
    s.shadeMoves.step(s.shade, moving, { ...IDLE_FRAME, move: s.side === 1 ? -1 : 1 }, DEFAULT_TUNING);
    s.shade = moving;
    s.shadePose = onWay ? onWay.pose : s.shadeMoves.pose();
  }

  function drawMeeting(s: Playing, t: number): void {
    const pose = heroPose(s.heroMoves.pose(), t);
    umbo.object.position.set(s.hero.pos.x, s.hero.pos.y, umbo.object.position.z);
    umbo.setPose(pose);
    const healed = ease(BEAT.heal, BEAT.heal + 0.5, t);
    umbo.setSick(s.sick ? 1 - healed : 0);
    umbo.setSpark(1.6 * bump(BEAT.heal, BEAT.heal + 1.1, t) + 0.8 * bump(BEAT.crowned - 0.1, BEAT.crowned + 0.7, t));

    const onWay = s.entrance.climb[Math.max(0, Math.floor((t - BEAT.climb) / STEP_SECONDS))];
    const at = onWay?.pos ?? s.shade.pos;
    const opacity = 1 - healed;
    const shut = ease(BEAT.dark, BEAT.dark + 0.25, t);
    shade.draw({ at, pose: { ...s.shadePose, eye: { ...s.shadePose.eye, open: s.shadePose.eye.open * (1 - shut) } }, opacity, glow: 1 - 0.8 * shut, front: true });

    const beat = t < BEAT.heal ? BEAT.dark : t < BEAT.crowned ? BEAT.heal : BEAT.crowned;
    rippleAge.value = Math.min(1, Math.max(0, (t - beat) / 1.3));
    rippleColor.value.copy(beat === BEAT.dark ? RED : beat === BEAT.heal ? GREEN : IVORY);
    ripple.visible = t > beat && rippleAge.value < 1;
    ripple.position.set(crownAt.x, crownAt.y + (beat === BEAT.crowned ? 0.95 : 0.5), 0.006);

    drawCrown(t, s.hero.pos, pose);
    run.value = ease(BEAT.crowned, BEAT.crowned + 1.7, t);
    fade.value = 1;
    ribs.visible = t > BEAT.crowned;
  }

  function drawCrown(t: number, hero: Vec2, pose: Pose): void {
    const [cx, cy] = apply(capMap(pose), 0, -65);
    const head = { x: hero.x + (cx * pose.facing) / UMBO.unitsPerTile, y: hero.y - cy / UMBO.unitsPerTile };
    const tried = 0.34 * ease(BEAT.lift, BEAT.drop - 0.05, t) * (1 - ease(BEAT.drop, BEAT.drop + 0.16, t));
    const tremble = tried * 0.22 * Math.sin(t * 46);
    const up = ease(BEAT.rise, BEAT.rise + 0.75, t);
    const on = ease(BEAT.rise + 0.8, BEAT.crowned, t);
    const high = crownAt.y + tried + 1.45 * up;
    const refused = ease(BEAT.drop, BEAT.drop + 0.4, t) * (1 - ease(BEAT.heal, BEAT.rise, t));
    crown.draw(
      { x: crownAt.x + (head.x - crownAt.x) * on, y: high + (head.y - high) * on },
      1 - 0.5 * ease(BEAT.rise + 0.35, BEAT.crowned, t),
      tremble + (on * (pose.facing * -(pose.cap.tilt + pose.lean) * Math.PI)) / 180,
      (1 + 1.2 * tried + 1.1 * up * (1 - 0.6 * on)) * (1 - 0.85 * refused),
      up === 1,
    );
  }

  /** The camera closes in on the meeting, then pulls back, once, until the giant is whole, and drops past it. */
  function drawGiant(t: number, cameraY: number): number {
    const near = ease(BEAT.turn, BEAT.wait, t);
    const back = ease(BEAT.crowned + 0.1, BEAT.pour + 0.9, t);
    const closest = stage.getViewport().visibleWidth > COLUMN_WIDTH ? ZOOM.nearWide : ZOOM.near;
    const zoom = closest ** (near * (1 - back)) * ZOOM.far ** back;
    const drop = Math.max(0, t - BEAT.fall + 0.35);
    const meeting = cameraY + (crownAt.y + 1.4 - cameraY) * near;
    const x = COLUMN_WIDTH / 2 + (crownAt.x - COLUMN_WIDTH / 2) * near;
    const y = meeting + (crownAt.y - 7 - meeting) * ease(BEAT.pullBack - 0.8, BEAT.pour + 0.9, t) - 34 * drop * drop;
    giant.look.value.set(x, y);
    giant.extent.value.copy(stage.halfCanvas).multiplyScalar(zoom);
    giant.split.value = ease(BEAT.split, BEAT.pullBack + 0.7, t) ** 1.2;
    split.visible = giant.split.value > 0;
    giant.dawn.value = ease(BEAT.pullBack, BEAT.pour + 0.8, t);
    giant.open.value = ease(BEAT.pullBack + 0.7, BEAT.pour + 0.3, t);
    giant.ribs.value = run.value;
    giant.pour.value = Math.max(0, (t - BEAT.pour) / 2.4);
    const covers = ease(BEAT.pullBack - 0.35, BEAT.pullBack + 0.45, t);
    const leaves = ease(BEAT.fall + 0.35, BEAT.fall + 1, t);
    giant.shown.value = covers * (1 - leaves);
    giantMesh.visible = giant.shown.value > 0;
    if (leaves > 0) return drawFall(t);
    stage.setShow({ at: covers === 1 ? 'nowhere' : 'level', actors: covers > 0, x, zoom });
    return y;
  }

  /** Back down the climb with the one mint spore, then in close on the game's first ledge. */
  function drawFall(t: number): number {
    const k = Math.min(1, Math.max(0, (t - BEAT.fall - 0.35) / (BEAT.land - BEAT.fall - 0.95)));
    const floor = stage.getViewport().visibleHeight / 2;
    const down = FALL - 20 + (floor - FALL + 20) * Math.sin((Math.PI / 2) * k) ** 1.25;
    const close = ease(BEAT.land - 1.1, BEAT.land + 0.5, t);
    const zoom = ZOOM.sprout ** close;
    const x = COLUMN_WIDTH / 2 + (ledge.x + 0.8 - COLUMN_WIDTH / 2) * close;
    const y = down + (ZOOM.sprout * floor - down) * close;
    const land = ease(BEAT.fall + 2.4, BEAT.land + 0.1, t);
    spores.at.value.set(COLUMN_WIDTH / 2 + (ledge.x - COLUMN_WIDTH / 2) * land + 1.3 * (1 - land) * Math.sin(t * 2.3), down + 1 + (ledge.y + 0.12 - down - 1) * land);
    spores.rush.value = Math.cos((Math.PI / 2) * k) * Math.min(1, 4 * k);
    if (t >= BEAT.fall + 1) {
      giant.look.value.set(x, y);
      giant.extent.value.copy(stage.halfCanvas).multiplyScalar(zoom);
    }
    stage.setShow({ at: place, actors: false, x, zoom });
    return y;
  }

  function drawSprout(s: Playing, t: number, now: number): void {
    if (t >= BEAT.land && !s.landed) {
      s.landed = true;
      wake.mark(ledge.x, ledge.y, now, 2.4);
    }
    const k = Math.min(1, Math.max(0, (t - BEAT.sprout) / 0.5));
    const grown = 1 - (1 - k) ** 3;
    sprout.object.visible = k > 0;
    sprout.object.position.set(ledge.x, ledge.y - 1.1 * SPROUT_SCALE * (1 - grown), 0);
    sprout.object.scale.setScalar(SPROUT_SCALE);
    const pose = sproutMoves.pose();
    const open = ease(BEAT.wake, BEAT.wake + 0.12, t) * (1 - bump(BEAT.wake + 0.3, BEAT.wake + 0.5, t));
    const up = ease(BEAT.wake + 0.55, BEAT.wake + 0.85, t);
    sprout.setPose({ ...pose, lean: -5 * up, eye: { ...pose.eye, open: pose.eye.open * open, lookY: -2.4 * up } });
    place.uniforms.light.value.set(ledge.x, ledge.y + 0.3, k);
    spores.shown.value = ease(BEAT.fall + 0.3, BEAT.fall + 0.9, t) * (1 - ease(BEAT.land, BEAT.land + 0.45, t));
    sporeMesh.visible = spores.shown.value > 0;
  }

  return {
    length: BEAT.card,
    sounds: ENDING_SOUNDS,
    music: (t) => (t < BEAT.split ? null : 'open'),
    follow: (before, run, pose) => trail.step(before, run.player, pose),
    begin(run, animator) {
      const entrance = trail.entrance(run.sick);
      const start = standing({ x: entrance.stand, y: crownAt.y });
      const side = sideOf(crownAt, entrance.stand);
      const shadeMoves = createAnimator(2, start, DEFAULT_TUNING);
      scene = {
        steps: 0,
        entrance,
        side,
        sick: run.sick !== undefined,
        hero: run.player,
        heroMoves: animator,
        shade: start,
        shadeMoves,
        shadePose: shadeMoves.pose(),
        landed: false,
      };
    },
    step() {
      if (!scene) return;
      const t = ++scene.steps * STEP_SECONDS;
      if (t < BEAT.fall + 1) {
        stepHero(scene, t);
        stepShade(scene, t);
      }
      if (t > BEAT.sprout) sproutMoves.step(standing(ledge), standing(ledge), IDLE_FRAME, DEFAULT_TUNING);
    },
    skip() {
      if (scene) scene.steps = Math.max(scene.steps, Math.ceil(BEAT.card / STEP_SECONDS));
    },
    reset() {
      scene = null;
      trail.reset();
      hide();
      umbo.setSpark(0);
    },
    frame(cameraY, now) {
      giant.time.value = now;
      if (!scene) {
        crown.draw(crownAt, 1, 0, 1, false);
        return cameraY;
      }
      const t = scene.steps * STEP_SECONDS;
      drawMeeting(scene, t);
      const y = drawGiant(t, cameraY);
      drawSprout(scene, t, now);
      return y;
    },
    time: () => (scene ? scene.steps * STEP_SECONDS : null),
  };
}

const RED = rgb(SICK_RED);
const GREEN = rgb(MINT);
const IVORY = rgb(0xffeecf);

/** The shadow's walk: four slow steps, with a stop in the middle. */
const walk = (t: number): number => 0.6 * ease(BEAT.walk, BEAT.walk + 1.1, t) + 0.4 * ease(BEAT.walk + 1.35, BEAT.wait, t);

/** What Umbo feels, over the pose his body has. */
function heroPose(pose: Pose, t: number): Pose {
  const afraid = ease(BEAT.climb + 0.1, BEAT.climb + 0.3, t) * (1 - ease(BEAT.wait, BEAT.wait + 0.3, t));
  const closed = ease(BEAT.wait + 0.25, BEAT.wait + 0.5, t) * (1 - ease(BEAT.heal + 0.45, BEAT.heal + 0.6, t));
  const down = bump(BEAT.drop, BEAT.turn, t);
  const up = ease(BEAT.rise, BEAT.rise + 0.4, t) * (1 - bump(BEAT.crowned - 0.15, BEAT.crowned + 0.35, t));
  return {
    ...pose,
    lean: pose.lean - 7 * afraid - 3 * up,
    eye: { ...pose.eye, open: pose.eye.open * (1 - closed), wide: Math.max(pose.eye.wide, afraid), lookY: pose.eye.lookY + 2 * down - 2.4 * up },
  };
}
