import {
  BufferGeometry,
  type Color,
  Line,
  LineBasicMaterial,
  Mesh,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderer,
  WebGLRenderTarget,
  type Camera,
  type Object3D,
  type Texture,
} from 'three';
import { createGlow, type Glow } from './glow';
import type { BandSet } from './bands';
import { BANDS_GLSL, bandAt, bandUniforms, sharedUniforms, type SharedUniforms } from './glsl';
import { cullMarks, type LiveMarks } from './marks';
import { motes } from './motes';
import type { QualityProfile } from './quality';
import type { Umbo } from './umbo';
import {
  canvasView,
  columnFill,
  COLUMN_WIDTH,
  columnViewport,
  FOV_DEGREES,
  type ColumnViewport,
} from './layout';
import { createScenery } from './scenery';

const COLUMN_CENTER_X = COLUMN_WIDTH / 2;
/**
 * The scenery's soft, layered shaders fill the screen around the column, and their cost grows with every pixel while a
 * dense screen shows them no sharper. They draw at most one pixel per CSS pixel and scale up; the column keeps the full ratio.
 */
const SCENERY_MAX_PIXEL_RATIO = 1;

/** The actors of the ending draw on this layer as well, so they can draw alone over the giant. */
export const ACTOR_LAYER = 2;

/** Somewhere else, with its own scenery behind the column and its own column. */
export interface Place {
  readonly back: Scene;
  readonly play: Scene;
  readonly uniforms: SharedUniforms;
  readonly marks: readonly Vector4[];
}

/** What a scene draws of a frame. */
export interface Show {
  /** Where the camera is: the level, another place, or nowhere, when the scene over it covers the canvas. */
  readonly at: Place | 'level' | 'nowhere';
  /** Draws the actors again over everything. */
  readonly actors: boolean;
  /** Where the camera looks across the column, in tiles. */
  readonly x: number;
  /** The camera's distance, 1 as in play and less nearer. */
  readonly zoom: number;
}

export interface Stage {
  scene: Scene;
  render: () => void;
  /** Height in tiles of the view's centre. */
  setCameraY: (y: number) => void;
  /** The ending's layers over the whole canvas: behind the level's column, and over everything. Both draw only in a show. */
  readonly behind: Scene;
  readonly over: Scene;
  /** Half the canvas, in tiles at the column, with the camera as in play. */
  readonly halfCanvas: Vector2;
  createPlace: (columnHeight: number, bands: BandSet, marks: readonly Vector4[]) => Place;
  setShow: (show: Show | null) => void;
  getViewport: () => ColumnViewport;
  /** Draw calls of the last render. */
  drawCalls: () => number;
  /** Triangles of the last render. */
  triangles: () => number;
  readonly uniforms: SharedUniforms;
  /** The renderer's pixel ratio, for point sizes. */
  readonly pixelRatio: { value: number };
  /** Drawing-buffer pixels per tile at one tile from the camera, so a point `size` tiles wide at depth `d` is `size * pointScale / d` pixels. */
  readonly pointScale: { value: number };
  /** Tracks Umbo, whose presence wakes the world around it. With `bloom`, its emissive parts glow softly. */
  setUmbo: (umbo: Umbo, bloom: boolean) => void;
  /**
   * Draws `root` from `camera` into `rect` of the canvas only, in CSS pixels from its top-left, over a fill of
   * `backdrop`. The ability card's demo plays this way, on its own little stage under a window in the card.
   */
  drawInset: (root: Object3D, camera: Camera, rect: Inset, backdrop: Color) => void;
  /** Compiles every shader now, each into the render target it draws to, so the first frame and a thing first seen mid-climb compile nothing. Call once the scene is built. */
  compileAll: () => void;
}

/** A rectangle of the canvas, in CSS pixels from its top-left corner. */
export interface Inset {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** Umbo's chest, where its presence is centred, this far above the feet in tiles. */
const CHEST = 0.45;

/** The frame straddles the column's edge, so it draws last, over the gameplay that covers its inner half. */
function buildFrame(scene: Scene, columnHeight: number): void {
  const frame = new Line(
    new BufferGeometry().setFromPoints([
      new Vector3(0, columnHeight, 0),
      new Vector3(0, 0, 0),
      new Vector3(COLUMN_WIDTH, 0, 0),
      new Vector3(COLUMN_WIDTH, columnHeight, 0),
      new Vector3(0, columnHeight, 0),
    ]),
    new LineBasicMaterial({ color: 0x8a8a94, depthTest: false }),
  );
  frame.name = 'outline';
  scene.add(frame);
}

const VIGNETTE_VERTEX = `
void main() {
  gl_Position = vec4(position.xy * 2.0, 0.0, 1.0);
}`;

const VIGNETTE_FRAGMENT = `
uniform vec4 column;
uniform float camera;
uniform float inColumn;
${BANDS_GLSL}
void main() {
  vec3 color = skyAt(camera) * 0.45;
  float outside = max(max(column.x - gl_FragCoord.x, gl_FragCoord.x - column.x - column.z), 0.0);
  float fade = smoothstep(0.0, column.z * 1.1, outside);
  gl_FragColor = vec4(color, inColumn + 0.6 * fade);
}`;

const UPSCALE_FRAGMENT = `
uniform sampler2D source;
uniform vec2 size;
// Catmull-Rom from five bilinear taps (the four corner taps weigh almost nothing), so the half-resolution scenery
// keeps crisp edges.
void main() {
  vec2 texels = vec2(textureSize(source, 0));
  vec2 p = gl_FragCoord.xy / size * texels;
  vec2 c = floor(p - 0.5) + 0.5;
  vec2 f = p - c;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  vec2 w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2;
  vec2 t0 = (c - 1.0) / texels;
  vec2 t3 = (c + 2.0) / texels;
  vec2 t12 = (c + w2 / w12) / texels;
  vec4 color = texture2D(source, t12) * w12.x * w12.y
    + texture2D(source, vec2(t12.x, t0.y)) * w12.x * w0.y + texture2D(source, vec2(t12.x, t3.y)) * w12.x * w3.y
    + texture2D(source, vec2(t0.x, t12.y)) * w0.x * w12.y + texture2D(source, vec2(t3.x, t12.y)) * w3.x * w12.y;
  float weight = w12.x * w12.y + w12.x * (w0.y + w3.y) + w12.y * (w0.x + w3.x);
  gl_FragColor = max(color / weight, 0.0);
}`;

/** Draws a smaller render of the scenery over the whole canvas. */
function upscale(source: Texture, size: Vector2): Mesh {
  const mesh = new Mesh(
    new PlaneGeometry(1, 1),
    new ShaderMaterial({ vertexShader: VIGNETTE_VERTEX, fragmentShader: UPSCALE_FRAGMENT, uniforms: { source: { value: source }, size: { value: size } }, depthTest: false, depthWrite: false }),
  );
  mesh.frustumCulled = false;
  mesh.name = 'upscale';
  return mesh;
}

/** Darkens the scenery beside the column towards the sky's own colour, more with distance, so the eye stays on the column. `inColumn` is how much it darkens behind the column itself. */
function vignette(column: Vector4, inColumn: number, uniforms: SharedUniforms): Mesh {
  const mesh = new Mesh(
    new PlaneGeometry(1, 1),
    new ShaderMaterial({
      vertexShader: VIGNETTE_VERTEX,
      fragmentShader: VIGNETTE_FRAGMENT,
      uniforms: { column: { value: column }, inColumn: { value: inColumn }, camera: uniforms.camera, ...bandUniforms(uniforms) },
      transparent: true,
      depthTest: false,
      depthWrite: false,
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = 1000;
  mesh.name = 'vignette';
  return mesh;
}

export function createStage(
  container: HTMLElement,
  columnHeight: number,
  bands: BandSet,
  quality: QualityProfile,
  marks: { readonly value: readonly Vector4[] },
): Stage {
  // Nothing drawn to the canvas reads depth: every material either skips the depth test or writes no depth, and the
  // frame line, which writes it, draws last. Without a depth buffer the GPU stores none of a dense screen's depth each frame.
  const renderer = new WebGLRenderer({ antialias: false, depth: false });
  renderer.setClearColor(0x000000);
  renderer.autoClear = false;
  renderer.info.autoReset = false;
  const canvas = renderer.domElement;
  canvas.style.position = 'absolute';
  canvas.style.left = '0';
  canvas.style.top = '0';
  container.appendChild(canvas);

  const uniforms = sharedUniforms(bands);
  const pixelRatio = { value: 1 };
  const pointScale = { value: 1 };
  const columnPx = new Vector4();
  let umbo: Umbo | null = null;
  let glow: Glow | null = null;
  const rimColor = new Vector3();
  const scenery = new Scene();
  scenery.name = 'back';
  // Below full scale the scenery draws into a smaller target, so its points and its vignette's column shrink with it.
  const sceneryTarget = new WebGLRenderTarget(1, 1, { depthBuffer: false });
  let sceneryScaled = false;
  const sceneryRatio = { value: 1 };
  const canvasPx = new Vector2();
  const upscaled = new Scene();
  upscaled.name = 'upscaled';
  upscaled.add(upscale(sceneryTarget.texture, canvasPx));
  const screen = { width: container.clientWidth, height: container.clientHeight };
  scenery.add(createScenery(columnHeight, uniforms, quality, sceneryRatio, screen, bands.veil === true), vignette(columnPx, bands.veil ? 0 : 0.22, uniforms));
  const frame = new Scene();
  frame.name = 'frame';
  buildFrame(frame, columnHeight);
  const scene = new Scene();
  scene.name = 'play';
  const frontMotes = motes({ count: quality.motesFront, near: 6, far: -4, seed: 6 }, uniforms, pixelRatio);
  frontMotes.renderOrder = 20;
  frontMotes.name = 'motes-front';
  scene.add(frontMotes);
  const camera = new PerspectiveCamera(FOV_DEGREES, 1, 0.1, 400);

  let viewport = columnViewport({ width: 1, height: 1 });
  let cameraY = 0;
  let columnRect = { x: 0, y: 0, width: 1, height: 1 };
  let distance = 1;
  let show: Show | null = null;
  const places: Place[] = [];
  const behind = new Scene();
  behind.name = 'ending-behind';
  const over = new Scene();
  over.name = 'ending-over';
  const halfCanvas = new Vector2(1, 1);
  function resize(): void {
    const width = container.clientWidth;
    const height = container.clientHeight;
    viewport = columnViewport({ width, height });
    uniforms.columnFill.value = columnFill({ width, height });

    renderer.setPixelRatio(Math.min(window.devicePixelRatio, quality.maxPixelRatio));
    renderer.setSize(width, height);
    pixelRatio.value = renderer.getPixelRatio();
    const scale = Math.min(quality.sceneryScale, SCENERY_MAX_PIXEL_RATIO / pixelRatio.value);
    sceneryScaled = scale < 1;
    sceneryRatio.value = pixelRatio.value * scale;
    renderer.getDrawingBufferSize(canvasPx);
    if (sceneryScaled) sceneryTarget.setSize(Math.ceil(canvasPx.x * scale), Math.ceil(canvasPx.y * scale));

    // The camera keeps the column's distance and pixels per tile. Only the field of view grows to
    // show the letterbox bars, so the column stays where columnViewport puts it.
    distance = viewport.visibleHeight / 2 / Math.tan((FOV_DEGREES * Math.PI) / 360);
    const tilePx = width / viewport.visibleWidth;
    columnRect = {
      x: (width - COLUMN_WIDTH * tilePx) / 2,
      y: viewport.letterbox.bottom,
      width: COLUMN_WIDTH * tilePx,
      height: height - viewport.letterbox.top - viewport.letterbox.bottom,
    };
    const { x, y, width: w, height: h } = columnRect;
    columnPx.set(x, y, w, h).multiplyScalar(sceneryRatio.value);
    const view = canvasView({ width, height }, viewport);
    halfCanvas.set(view.visibleWidth, view.visibleHeight).multiplyScalar(0.5);
    camera.fov = (2 * Math.atan(view.visibleHeight / 2 / distance) * 180) / Math.PI;
    camera.aspect = width / height;
    camera.position.set(show?.x ?? COLUMN_CENTER_X, cameraY, distance * (show?.zoom ?? 1));
    for (const place of places) place.uniforms.columnFill.value = uniforms.columnFill.value;
    camera.updateProjectionMatrix();
    pointScale.value = canvasPx.y / 2 / Math.tan((camera.fov * Math.PI) / 360);
  }

  function update(shown: SharedUniforms, from: readonly Vector4[], time: number): void {
    shown.time.value = time;
    shown.camera.value = cameraY;
    const live: LiveMarks = { value: shown.marks.value, count: 0, rings: 0 };
    cullMarks(from, time, cameraY - halfCanvas.y, cameraY + halfCanvas.y, live);
    shown.markCount.value = live.count;
    shown.markRings.value = live.rings;
  }

  /** The column on the canvas when the show's camera looks from `x` at `zoom`. */
  function seenColumn({ x, zoom }: Show): typeof columnRect {
    const tilePx = columnRect.width / COLUMN_WIDTH / zoom;
    const middle = columnRect.x + columnRect.width / 2;
    const left = Math.max(0, middle - x * tilePx);
    return { ...columnRect, x: left, width: Math.max(0, Math.min(2 * middle, middle + (COLUMN_WIDTH - x) * tilePx) - left) };
  }

  /** A column over its scenery. The canvas shows more world than the column in the letterbox bars, so gameplay is clipped to the column and the frame line draws after it. */
  function drawColumn(back: Scene, between: Scene | null, play: Scene): void {
    renderer.setRenderTarget(sceneryScaled ? sceneryTarget : null);
    renderer.clear();
    renderer.render(back, camera);
    if (sceneryScaled) {
      renderer.setRenderTarget(null);
      renderer.clear();
      renderer.render(upscaled, camera);
    }
    if (between) renderer.render(between, camera);
    renderer.setScissorTest(true);
    const { x, y, width, height } = show ? seenColumn(show) : columnRect;
    renderer.setScissor(x, y, width, height);
    renderer.render(play, camera);
    renderer.setScissorTest(false);
    // The frame line is as tall as the level, so another place shows none.
    if (play !== scene) return;
    renderer.setScissorTest(true);
    // The frame draws over its own 1 px halo only, so it cannot show in the bars past the column's edge.
    const halo = 1 / renderer.getPixelRatio();
    renderer.setScissor(x - halo, y - halo, width + 2 * halo, height + 2 * halo);
    renderer.render(frame, camera);
    renderer.setScissorTest(false);
  }

  /** Draws everything in `root`, hidden or out of view, into one pixel. A GPU finishes building a program at its first draw, which would stall the ending at each new sight. */
  function drawOnce(root: Scene, target: WebGLRenderTarget | null): void {
    const before: { object: Object3D; visible: boolean; frustumCulled: boolean }[] = [];
    root.traverse((object) => {
      before.push({ object, visible: object.visible, frustumCulled: object.frustumCulled });
      object.visible = true;
      object.frustumCulled = false;
    });
    renderer.setRenderTarget(target);
    renderer.setScissorTest(true);
    renderer.setScissor(0, 0, 1, 1);
    renderer.render(root, camera);
    renderer.setScissorTest(false);
    renderer.setRenderTarget(null);
    for (const { object, visible, frustumCulled } of before) Object.assign(object, { visible, frustumCulled });
  }

  resize();
  window.addEventListener('resize', resize);

  return {
    scene,
    behind,
    over,
    halfCanvas,
    createPlace(height, bands, marks) {
      const there = sharedUniforms(bands);
      there.columnFill.value = uniforms.columnFill.value;
      const back = new Scene();
      back.name = `back-${places.length}`;
      back.add(createScenery(height, there, quality, sceneryRatio, screen, false), vignette(columnPx, 0.22, there));
      const play = new Scene();
      play.name = `play-${places.length}`;
      const place = { back, play, uniforms: there, marks };
      places.push(place);
      return place;
    },
    setShow(next) {
      show = next;
      camera.position.x = next?.x ?? COLUMN_CENTER_X;
      camera.position.z = distance * (next?.zoom ?? 1);
    },
    uniforms,
    pixelRatio,
    pointScale,
    setUmbo(next, bloom) {
      umbo = next;
      if (!bloom) return;
      glow = createGlow(next, uniforms, quality);
      // Between the terrain and Umbo: the bloom glows over the rock but leaves Umbo's own pixels crisp.
      glow.bloom.renderOrder = 0;
      glow.bloom.name = 'bloom';
      scene.add(glow.bloom);
    },
    render() {
      const time = performance.now() / 1000;
      update(uniforms, marks.value, time);
      if (umbo) {
        const { x, y } = umbo.object.position;
        uniforms.light.value.set(x, y + CHEST, 1);
        umbo.setRimColor(bandAt(uniforms.glowBand.value, y, bands, rimColor));
      }
      renderer.info.reset();
      glow?.render(renderer, scene);
      const at = show?.at ?? 'level';
      if (at === 'level') drawColumn(scenery, show && behind, scene);
      else if (at !== 'nowhere') {
        update(at.uniforms, at.marks, time);
        drawColumn(at.back, null, at.play);
      }
      if (!show) return;
      renderer.render(over, camera);
      if (!show.actors) return;
      camera.layers.set(ACTOR_LAYER);
      renderer.render(scene, camera);
      camera.layers.set(0);
    },
    drawInset(root, insetCamera, { left, top, width, height }, backdrop) {
      const bottom = container.clientHeight - top - height;
      renderer.setScissorTest(true);
      renderer.setScissor(left, bottom, width, height);
      renderer.setViewport(left, bottom, width, height);
      renderer.setClearColor(backdrop);
      renderer.clear();
      renderer.render(root, insetCamera);
      renderer.setClearColor(0x000000);
      renderer.setViewport(0, 0, container.clientWidth, container.clientHeight);
      renderer.setScissorTest(false);
    },
    setCameraY(y) {
      cameraY = y;
      camera.position.y = y;
    },
    compileAll() {
      // three.js keys a program on the render target's colour space, so each root compiles into the target it draws to.
      renderer.setRenderTarget(sceneryScaled ? sceneryTarget : null);
      for (const back of [scenery, ...places.map((place) => place.back)]) renderer.compile(back, camera);
      renderer.setRenderTarget(null);
      const roots = [...(sceneryScaled ? [upscaled] : []), scene, frame, behind, over, ...places.map((place) => place.play)];
      for (const root of roots) renderer.compile(root, camera);
      glow?.compile(renderer, scene);
      if (places.length === 0) return;
      for (const { back } of places) drawOnce(back, sceneryScaled ? sceneryTarget : null);
      for (const root of [scene, behind, over, ...places.map((place) => place.play)]) drawOnce(root, null);
    },
    getViewport: () => viewport,
    drawCalls: () => renderer.info.render.calls,
    triangles: () => renderer.info.render.triangles,
  };
}
