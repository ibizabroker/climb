import {
  BufferGeometry,
  Color,
  Line,
  LineBasicMaterial,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { createBloom, type PixelRect } from './bloom';
import { createGlow, type Glow } from './glow';
import {
  canvasView,
  COLUMN_WIDTH,
  columnViewport,
  type ColumnViewport,
} from './layout';
import { NEON } from './palette';
import type { QualityProfile } from './quality';
import { createScenery } from './scenery';
import { createSparks } from './sparks';
import { createUmboLight } from './umbo-light';

const FOV_DEGREES = 40;
const MAX_PIXEL_RATIO = 2;
const COLUMN_CENTER_X = COLUMN_WIDTH / 2;
/** How much of the scenery the column's tint covers. */
const COLUMN_TINT_OPACITY = 0.8;
const RAIL_WIDTH = 0.1;

export interface Stage {
  scene: Scene;
  /** Uniforms the lit materials share. */
  glow: Glow;
  render: () => void;
  /** Height in tiles of the view's centre. */
  setCameraY: (y: number) => void;
  getViewport: () => ColumnViewport;
  /** Draw calls of the last render. */
  drawCalls: () => number;
  /** Triangles of the last render. */
  triangles: () => number;
}

/** The scenery shows through the column, dimmed, so gameplay reads over it. */
function buildColumn(scene: Scene, columnHeight: number, quality: QualityProfile, glow: Glow): void {
  const tint = new Mesh(
    new PlaneGeometry(COLUMN_WIDTH, columnHeight),
    new MeshBasicMaterial({ color: new Color(NEON.columnTint), transparent: true, opacity: COLUMN_TINT_OPACITY }),
  );
  tint.position.set(COLUMN_CENTER_X, columnHeight / 2, -0.05);
  scene.add(tint, createUmboLight(glow), createSparks(quality.sparks, glow));
}

/**
 * The frame straddles the column's edge, so it draws last, over the gameplay and its bloom. Rails of the same
 * colour run along the inside of each side and the floor, so the edges read even where the column fills the screen
 * or an upscaled canvas blurs the line.
 */
function buildFrame(scene: Scene, columnHeight: number): void {
  const frame = new Line(
    new BufferGeometry().setFromPoints([
      new Vector3(0, columnHeight, 0),
      new Vector3(0, 0, 0),
      new Vector3(COLUMN_WIDTH, 0, 0),
      new Vector3(COLUMN_WIDTH, columnHeight, 0),
      new Vector3(0, columnHeight, 0),
    ]),
    new LineBasicMaterial({ color: NEON.frame, depthTest: false }),
  );
  const railMaterial = new MeshBasicMaterial({ color: NEON.frame, depthTest: false });
  for (const x of [RAIL_WIDTH / 2, COLUMN_WIDTH - RAIL_WIDTH / 2]) {
    const rail = new Mesh(new PlaneGeometry(RAIL_WIDTH, columnHeight), railMaterial);
    rail.position.set(x, columnHeight / 2, 0);
    scene.add(rail);
  }
  const floor = new Mesh(new PlaneGeometry(COLUMN_WIDTH, RAIL_WIDTH), railMaterial);
  floor.position.set(COLUMN_CENTER_X, RAIL_WIDTH / 2, 0);
  scene.add(floor);
  scene.add(frame);
}

export function createStage(container: HTMLElement, columnHeight: number, quality: QualityProfile): Stage {
  const renderer = new WebGLRenderer({ antialias: false });
  renderer.setClearColor(NEON.skyLow);
  renderer.autoClear = false;
  renderer.info.autoReset = false;
  const canvas = renderer.domElement;
  canvas.style.position = 'absolute';
  canvas.style.left = '0';
  canvas.style.top = '0';
  container.appendChild(canvas);

  const glow = createGlow();
  const started = performance.now();
  const scenery = new Scene();
  scenery.add(createScenery(columnHeight, quality, glow));
  const frame = new Scene();
  buildFrame(frame, columnHeight);
  const scene = new Scene();
  buildColumn(scene, columnHeight, quality, glow);
  const camera = new PerspectiveCamera(FOV_DEGREES, 1, 0.1, 400);
  const bloom = createBloom(renderer, quality, glow);

  let viewport = columnViewport({ width: 1, height: 1 });
  let cameraY = 0;
  let columnRect: PixelRect = { x: 0, y: 0, width: 1, height: 1 };
  const canvasSize = new Vector2(1, 1);

  function resize(): void {
    const width = container.clientWidth;
    const height = container.clientHeight;
    viewport = columnViewport({ width, height });

    renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
    renderer.setSize(width, height);
    canvasSize.set(width, height);
    glow.pointScale.value = (height * renderer.getPixelRatio()) / 2;

    // The camera keeps the column's distance and pixels per tile. Only the field of view grows to
    // show the letterbox bars, so the column stays where columnViewport puts it.
    const distance = viewport.visibleHeight / 2 / Math.tan((FOV_DEGREES * Math.PI) / 360);
    const tilePx = width / viewport.visibleWidth;
    columnRect = {
      x: (width - COLUMN_WIDTH * tilePx) / 2,
      y: viewport.letterbox.bottom,
      width: COLUMN_WIDTH * tilePx,
      height: height - viewport.letterbox.top - viewport.letterbox.bottom,
    };
    const view = canvasView({ width, height }, viewport);
    camera.fov = (2 * Math.atan(view.visibleHeight / 2 / distance) * 180) / Math.PI;
    camera.aspect = width / height;
    camera.position.set(COLUMN_CENTER_X, cameraY, distance);
    camera.updateProjectionMatrix();
  }

  resize();
  window.addEventListener('resize', resize);

  return {
    scene,
    glow,
    render() {
      glow.time.value = (performance.now() - started) / 1000;
      renderer.info.reset();
      renderer.clear();
      renderer.render(scenery, camera);
      // The canvas shows more world than the column in the letterbox bars, so gameplay and its bloom are
      // clipped to the column and the frame line draws after them.
      renderer.setScissorTest(true);
      renderer.setScissor(columnRect.x, columnRect.y, columnRect.width, columnRect.height);
      renderer.render(scene, camera);
      bloom.render(scene, camera, columnRect, canvasSize);
      // The frame draws over its own 1 px halo only, so it cannot show in the bars past the column's edge.
      const halo = 1 / renderer.getPixelRatio();
      renderer.setScissor(columnRect.x - halo, columnRect.y - halo, columnRect.width + 2 * halo, columnRect.height + 2 * halo);
      renderer.render(frame, camera);
      renderer.setScissorTest(false);
    },
    setCameraY(y) {
      cameraY = y;
      camera.position.y = y;
      glow.cameraY.value = y;
    },
    getViewport: () => viewport,
    drawCalls: () => renderer.info.render.calls,
    triangles: () => renderer.info.render.triangles,
  };
}
