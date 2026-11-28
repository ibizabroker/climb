import { UMBO } from '../art/umbo/spec';
import type { FootPose, Pose } from './pose';

export type PartId = (typeof UMBO.parts)[number]['id'];

/** A 2D affine map in art units: x' = a x + c y + e, y' = b x + d y + f. */
export type Affine = readonly [a: number, b: number, c: number, d: number, e: number, f: number];

const M = UMBO.motion;
const V = UMBO.view;
const RADIANS = Math.PI / 180;
const HIDDEN: Affine = [0, 0, 0, 0, 0, 0];
const LID_SHOWS_ABOVE = 0.01;
const PIVOT = Object.fromEntries(UMBO.parts.map((part) => [part.id, part.pivot])) as Record<
  PartId,
  readonly [number, number]
>;

const translate = (x: number, y: number): Affine => [1, 0, 0, 1, x, y];
const scale = (sx: number, sy: number): Affine => [sx, 0, 0, sy, 0, 0];

function rotate(degrees: number): Affine {
  const cos = Math.cos(degrees * RADIANS);
  const sin = Math.sin(degrees * RADIANS);
  return [cos, sin, -sin, cos, 0, 0];
}

/** Applies the rightmost map first, as an SVG transform list does. */
function chain(...maps: readonly Affine[]): Affine {
  return maps.reduce((m, n) => [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ]);
}

const about = (map: Affine, x: number, y: number): Affine => chain(translate(x, y), map, translate(-x, -y));

function footMap(foot: FootPose, restX: number): Affine {
  return chain(translate(foot.x - restX, foot.y), about(rotate(foot.turn), restX, 0));
}

/** The part of a pose that places the cap. */
export type CapFrame = Pick<Pose, 'x' | 'lean' | 'bodyY' | 'sy' | 'cap'>;

export function capMap({ x, lean, bodyY, sy, cap }: CapFrame): Affine {
  return chain(
    translate(x, 0),
    rotate(lean),
    translate(cap.dx, bodyY + M.cap.seatY * sy - cap.lift),
    rotate(cap.tilt),
    scale(cap.sx, cap.sy),
    translate(0, -M.cap.seatY),
  );
}

type Eye = readonly [x: number, y: number, rx: number, ry: number];

/** Where each part's drawing goes for a pose, before the figure is flipped to its facing. */
export function partTransforms(pose: Pose): Record<PartId, Affine> {
  const { eye } = pose;
  const S = M.eyes.surprised;
  const root = translate(pose.x, 0);
  const lean = chain(root, rotate(pose.lean));
  const body = chain(lean, translate(0, pose.bodyY), scale(pose.sx, pose.sy));
  const onCap = capMap(pose);
  const eyes = chain(body, translate(eye.lookX, eye.lookY + S.shiftY * eye.wide));
  const eyeMap = (e: Eye): Affine => {
    const open = scale(1 + (S.scaleX - 1) * eye.wide, eye.open * (1 + (S.scaleY - 1) * eye.wide));
    return chain(eyes, about(open, e[0], e[1]));
  };
  const lidMap = (e: Eye, direction: 1 | -1): Affine => {
    if (eye.lid <= LID_SHOWS_ABOVE) return HIDDEN;
    const D = M.eyes.determined;
    const tilt = direction * D.tilt * Math.min(1, eye.lid / D.lid);
    return chain(eyes, translate(0, eye.lid * 2 * e[3]), about(rotate(tilt), e[0], e[1] - e[3]));
  };
  return {
    /** Fixed on the root, as the design sheet draws it: only the chest glow follows the core value. */
    halo: root,
    tassel_back: chain(onCap, about(rotate(pose.tasselBack), ...PIVOT.tassel_back)),
    cap_under: onCap,
    foot_back: chain(root, footMap(pose.footBack, V.footB)),
    arm_back: chain(body, about(rotate(pose.armBack), ...PIVOT.arm_back)),
    arm_front: chain(body, about(rotate(pose.armFront), ...PIVOT.arm_front)),
    body,
    core_glow: chain(body, about(scale(pose.core, pose.core), ...PIVOT.core_glow)),
    core: body,
    eye_far: eyeMap(V.eyeFar),
    eye_near: eyeMap(V.eyeNear),
    lid_far: lidMap(V.eyeFar, -1),
    lid_near: lidMap(V.eyeNear, 1),
    foot_front: chain(root, footMap(pose.footFront, V.footF)),
    cap: onCap,
    cap_spots: onCap,
    tassel_front: chain(onCap, about(rotate(pose.tasselFront), ...PIVOT.tassel_front)),
  };
}

export function apply(map: Affine, x: number, y: number): readonly [number, number] {
  return [map[0] * x + map[2] * y + map[4], map[1] * x + map[3] * y + map[5]];
}
