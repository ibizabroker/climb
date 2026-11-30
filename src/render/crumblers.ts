import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, MeshBasicMaterial } from 'three';
import type { Crumbler } from '../level/entities';
import { SHAKE_STEPS } from '../sim/crumble';
import type { CrumblerState, RunState } from '../sim/run-types';
import { STEP_HZ, type Rect } from '../sim/types';
import type { TerrainPiece } from './terrain';

/** Seconds a fallen crumbler takes to drop out of sight. */
export const FALL_SECONDS = 0.9;
/** Seconds a returned crumbler takes to fade back in before it is part of the rock again. */
export const RETURN_SECONDS = 0.35;

/** Fallen pieces drawn at once, each its own draw call. Past this the oldest, already mostly faded, vanish early. */
export const MAX_FALLING = 2;

const GRAVITY = 4.4;
const TUMBLE = 0.7;

/** Where one crumbler draws. `seated` is part of the terrain's own field, and the rest place the loose piece. */
export interface CrumblerLook {
  readonly seated: boolean;
  /** Tiles the piece is moved from where it was built. */
  readonly x: number;
  readonly y: number;
  /** Radians about the piece's centre. */
  readonly angle: number;
  readonly opacity: number;
}

const SEATED: CrumblerLook = { seated: true, x: 0, y: 0, angle: 0, opacity: 1 };

/**
 * What a crumbler looks like in `state`. `returnAge` is the seconds since it came back, or null when it did not
 * just come back. A shaking one trembles harder the closer it is to falling. A fallen one drops, tumbles toward
 * `side`, and fades, then draws nothing until it returns.
 */
export function crumblerLook(state: CrumblerState, returnAge: number | null, side: 1 | -1): CrumblerLook {
  switch (state.kind) {
    case 'standing':
      if (returnAge === null || returnAge >= RETURN_SECONDS) return SEATED;
      return { ...SEATED, seated: false, opacity: returnAge / RETURN_SECONDS };
    case 'shaking': {
      const strength = 0.35 + (0.65 * state.steps) / SHAKE_STEPS;
      return {
        seated: false,
        x: 0.06 * strength * Math.sin(state.steps * 1.7),
        y: 0.03 * strength * Math.sin(state.steps * 2.3 + 1),
        angle: 0,
        opacity: 1,
      };
    }
    case 'gone': {
      const seconds = state.steps / STEP_HZ;
      return {
        seated: false,
        x: 0,
        y: -GRAVITY * seconds * seconds,
        angle: side * TUMBLE * seconds,
        opacity: Math.max(0, 1 - seconds / FALL_SECONDS),
      };
    }
  }
}

/** One crack: a thin zigzag from the top face down into the ledge, as flat segments of `[x0, y0, x1, y1]` in tiles. */
export type Crack = readonly (readonly [number, number, number, number])[];

const CRACK_DEPTH = 0.62;
const CRACK_STEPS = 4;
const CRACK_WIDTH = 0.08;
const CRACK_COLOR: readonly [number, number, number] = [0.5, 0.68, 0.7];
const CRACK_ALPHA = 0.8;

/** A small deterministic 0..1 sequence from two integers, so a crumbler's cracks are the same on every load. */
function noise(a: number, b: number): number {
  let h = Math.imul(a + 1, 0x9e3779b1) ^ Math.imul(b + 1, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 0x100000000;
}

/** About one crack for every two tiles of the ledge's width, each starting on its top face, never past the rect. */
export function cracksOf(rect: Rect, index: number): Crack[] {
  const count = Math.max(1, Math.round((rect.right - rect.left) / 2));
  const depth = Math.min(CRACK_DEPTH, rect.top - rect.bottom - 0.1);
  return Array.from({ length: count }, (_, k) => {
    const slot = (rect.right - rect.left) / count;
    let x = rect.left + slot * (k + 0.2 + 0.6 * noise(index, k));
    let y = rect.top;
    const segments: [number, number, number, number][] = [];
    for (let i = 0; i < CRACK_STEPS; i++) {
      const nextX = Math.min(rect.right - 0.1, Math.max(rect.left + 0.1, x + (noise(index * 7 + k, i) - 0.5) * 0.3));
      const nextY = y - depth / CRACK_STEPS;
      segments.push([x, y, nextX, nextY]);
      x = nextX;
      y = nextY;
    }
    return segments;
  });
}

export interface Crumblers {
  /** The cracks that mark every crumbler, one mesh for all of them, or nothing in a world with no crumblers. */
  readonly objects: readonly Mesh[];
  /** Draws every crumbler as `run` has it. `now` is seconds, and times the fade back in. */
  frame(run: RunState, now: number): void;
  /** Forgets which crumblers fell, for a run that was just placed: a respawn or a replay start restores them with no fade. */
  reset(): void;
}

/** Quads for the cracks of every crumbler, rebuilt only for a crumbler whose look changed. */
function createCracks(crumblers: readonly Crumbler[]) {
  const rest = crumblers.map(({ rect, index }) => cracksOf(rect, index).flat());
  const starts: number[] = [];
  let total = 0;
  for (const segments of rest) {
    starts.push(total);
    total += segments.length * 4;
  }
  const positions = new Float32Array(total * 3);
  const colors = new Float32Array(total * 4);
  const indices: number[] = [];
  for (let v = 0; v < total; v += 4) indices.push(v, v + 2, v + 1, v + 2, v + 3, v + 1);
  const geometry = new BufferGeometry();
  const position = new BufferAttribute(positions, 3);
  const color = new BufferAttribute(colors, 4);
  geometry.setAttribute('position', position);
  geometry.setAttribute('color', color);
  geometry.setIndex(indices);
  const mesh = new Mesh(geometry, new MeshBasicMaterial({ vertexColors: true, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, side: DoubleSide, forceSinglePass: true }));
  mesh.name = 'crumbler-cracks';
  mesh.material.name = 'crumbler-cracks';
  mesh.frustumCulled = false;

  const shown: (CrumblerLook | null)[] = crumblers.map(() => null);
  return {
    mesh,
    /** Lays crumbler `i`'s cracks where its piece is. `opacity` 0 draws nothing. */
    place(i: number, rect: Rect, look: CrumblerLook) {
      const last = shown[i];
      if (last && last.x === look.x && last.y === look.y && last.angle === look.angle && last.opacity === look.opacity) return;
      shown[i] = look;
      const cx = (rect.left + rect.right) / 2;
      const cy = (rect.bottom + rect.top) / 2;
      const sin = Math.sin(look.angle);
      const cos = Math.cos(look.angle);
      const at = (x: number, y: number): [number, number] => [cx + cos * (x - cx) - sin * (y - cy) + look.x, cy + sin * (x - cx) + cos * (y - cy) + look.y];
      let v = starts[i]!;
      for (const [x0, y0, x1, y1] of rest[i]!) {
        const length = Math.hypot(x1 - x0, y1 - y0);
        const nx = ((y1 - y0) / length) * (CRACK_WIDTH / 2);
        const ny = (-(x1 - x0) / length) * (CRACK_WIDTH / 2);
        for (const [x, y] of [at(x0 - nx, y0 - ny), at(x0 + nx, y0 + ny), at(x1 - nx, y1 - ny), at(x1 + nx, y1 + ny)]) {
          positions.set([x, y, 0.01], v * 3);
          colors.set([...CRACK_COLOR, CRACK_ALPHA * look.opacity], v * 4);
          v++;
        }
      }
      position.needsUpdate = true;
      color.needsUpdate = true;
    },
  };
}

/** Draws each crumbler as its own terrain piece, so the static field never rebakes while the player climbs past. */
export function createCrumblers(crumblers: readonly Crumbler[], pieces: readonly TerrainPiece[]): Crumblers {
  const wasGone = crumblers.map(() => false);
  const returnedAt: (number | null)[] = crumblers.map(() => null);
  const cracks = createCracks(crumblers);
  return {
    objects: crumblers.length > 0 ? [cracks.mesh] : [],
    reset() {
      wasGone.fill(false);
      returnedAt.fill(null);
    },
    frame(run, now) {
      const falling: { piece: TerrainPiece; steps: number }[] = [];
      crumblers.forEach(({ index, rect }, i) => {
        const piece = pieces[i]!;
        const state = run.crumblers[index]!;
        if (state.kind === 'gone') wasGone[i] = true;
        else if (wasGone[i]) {
          wasGone[i] = false;
          if (state.kind === 'standing') returnedAt[i] = now;
        }
        const since = returnedAt[i] ?? null;
        const look = crumblerLook(state, since === null ? null : now - since, index % 2 === 0 ? 1 : -1);
        piece.seat(look.seated);
        cracks.place(i, rect, look);
        if (look.seated) return;
        const cx = (rect.left + rect.right) / 2;
        const cy = (rect.bottom + rect.top) / 2;
        const sin = Math.sin(look.angle);
        const cos = Math.cos(look.angle);
        piece.mesh.position.set(cx - (cos * cx - sin * cy) + look.x, cy - (sin * cx + cos * cy) + look.y, 0);
        piece.mesh.rotation.z = look.angle;
        piece.mesh.visible = look.opacity > 0;
        piece.setOpacity(look.opacity);
        if (state.kind === 'gone' && piece.mesh.visible) falling.push({ piece, steps: state.steps });
      });
      falling.sort((a, b) => a.steps - b.steps);
      for (const { piece } of falling.slice(MAX_FALLING)) piece.mesh.visible = false;
    },
  };
}
