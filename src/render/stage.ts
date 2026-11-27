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
  Vector3,
  WebGLRenderer,
} from 'three';
import {
  COLUMN_MAX_HEIGHT,
  COLUMN_WIDTH,
  columnViewport,
  type ColumnViewport,
} from './layout';

const FOV_DEGREES = 40;
const MAX_PIXEL_RATIO = 2;
const COLUMN_CENTER_X = COLUMN_WIDTH / 2;

export interface Stage {
  scene: Scene;
  render: () => void;
  getViewport: () => ColumnViewport;
}

function buildColumn(scene: Scene): void {
  const fill = new Mesh(
    new PlaneGeometry(COLUMN_WIDTH, COLUMN_MAX_HEIGHT),
    new MeshBasicMaterial({ color: new Color(0x1d1d22) }),
  );
  fill.position.set(COLUMN_CENTER_X, COLUMN_MAX_HEIGHT / 2, -0.01);
  scene.add(fill);

  const frame = new Line(
    new BufferGeometry().setFromPoints([
      new Vector3(0, 0, 0),
      new Vector3(COLUMN_WIDTH, 0, 0),
      new Vector3(COLUMN_WIDTH, COLUMN_MAX_HEIGHT, 0),
      new Vector3(0, COLUMN_MAX_HEIGHT, 0),
      new Vector3(0, 0, 0),
    ]),
    new LineBasicMaterial({ color: 0x8a8a94 }),
  );
  scene.add(frame);
}

export function createStage(container: HTMLElement): Stage {
  const renderer = new WebGLRenderer({ antialias: false });
  renderer.setClearColor(0x0b0b0f);
  const canvas = renderer.domElement;
  canvas.style.position = 'absolute';
  canvas.style.left = '0';
  container.appendChild(canvas);

  const scene = new Scene();
  buildColumn(scene);
  const camera = new PerspectiveCamera(FOV_DEGREES, 1, 0.1, 200);

  let viewport = columnViewport({ width: 1, height: 1 });

  function resize(): void {
    const width = container.clientWidth;
    const height = container.clientHeight;
    viewport = columnViewport({ width, height });

    const contentHeight = height - viewport.letterbox.top - viewport.letterbox.bottom;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
    renderer.setSize(width, contentHeight);
    canvas.style.top = `${viewport.letterbox.top}px`;

    const halfHeight = viewport.visibleHeight / 2;
    camera.aspect = viewport.visibleWidth / viewport.visibleHeight;
    camera.position.set(
      COLUMN_CENTER_X,
      halfHeight,
      halfHeight / Math.tan((FOV_DEGREES * Math.PI) / 360),
    );
    camera.updateProjectionMatrix();
  }

  resize();
  window.addEventListener('resize', resize);

  return {
    scene,
    render: () => renderer.render(scene, camera),
    getViewport: () => viewport,
  };
}
