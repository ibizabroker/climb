/**
 * The parts a fungus is built from. Every vertex carries its part and coordinates local to that part, so the
 * shader can shade each fragment as the anatomy it belongs to: fibres down a stipe, gills converging under a cap.
 * The numbers are shared with the GLSL in `fungi.ts`.
 */
export const PART = {
  /** u across, -1 to 1. v tiles below the cap, so gill light falls off down the stipe. */
  stipe: 0,
  /** u across the cap, -1 to 1. v up from the rim line, 0 to 1 at the crown. */
  cap: 1,
  /** The gills under a cap as an ellipse: u, v the unit ellipse, centred on the stipe. */
  gill: 2,
  /** The annulus skirt: u across, v down it, 0 to 1. */
  ring: 3,
  /** The cup at a stipe's base: u across, v up it, 0 to 1. */
  volva: 4,
  /** A bracket's top: u, v the unit ellipse, centred where it meets the stipe. */
  shelf: 5,
  /** A bracket's glowing pore surface, a thin crescent under its rim. */
  pores: 6,
  /** A hanging thread: u across, v from where it hangs, 0, to its tip, 1. */
  thread: 7,
  /** A glowing bead at a thread's tip, as the unit disc. */
  bead: 8,
  /** A raised wart or scale on a cap, as the unit disc. */
  wart: 9,
  /** The earth a cluster grows from: u, v the unit ellipse. */
  mound: 10,
} as const;
export type Part = (typeof PART)[keyof typeof PART];

export type Point = readonly [number, number];
/** A vertex: x, y in tiles, then the part's local u and v, and how near the silhouette it is, 0 inside to 1 on it. */
type Vertex = readonly [number, number, number, number, number];

/** Triangles of fungus parts, and the soft cones of light the gills cast, built as flat arrays for one mesh each. */
export class Shapes {
  readonly position: number[] = [];
  /** Part, u, v, edge per vertex. */
  readonly part: number[] = [];
  /** Per vertex, the object's random number, so no two caps share a texture, and its size in tiles, so textures keep their scale. */
  readonly object: number[] = [];
  /** Light cast below gills: x, y, u across, v down, per vertex. */
  readonly spill: number[] = [];
  /** The random number of the object being built. */
  seed = 0;
  /** The size in tiles of the object being built. */
  size = 1;

  tri(kind: Part, a: Vertex, b: Vertex, c: Vertex): void {
    for (const [x, y, u, v, edge] of [a, b, c]) {
      this.position.push(x, y);
      this.part.push(kind, u, v, edge);
      this.object.push(this.seed, this.size);
    }
  }

  quad(kind: Part, a: Vertex, b: Vertex, c: Vertex, d: Vertex): void {
    this.tri(kind, a, b, c);
    this.tri(kind, a, c, d);
  }

  /** An ellipse sector from angle `from` to `to`. Local coordinates are the unit ellipse, and the rim is the silhouette. */
  sector(kind: Part, cx: number, cy: number, rx: number, ry: number, from = 0, to = Math.PI * 2, steps = 16): void {
    steps = Math.max(steps, Math.ceil(rx * Math.abs(to - from) * 1.2));
    const rim = (a: number): Vertex => [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry, Math.cos(a), Math.sin(a), 1];
    for (let i = 0; i < steps; i++) {
      this.tri(kind, [cx, cy, 0, 0, 0], rim(from + ((to - from) * i) / steps), rim(from + ((to - from) * (i + 1)) / steps));
    }
  }

  /**
   * A strip along a path, `half` wide either side, with u running -1 to 1 across it and `v(t)` along it.
   * Its sides are the silhouette.
   */
  strip(kind: Part, at: (t: number) => Point, half: (t: number) => number, v: (t: number) => number, steps: number): void {
    for (let i = 0; i < steps; i++) {
      const t0 = i / steps;
      const t1 = (i + 1) / steps;
      const [x0, y0] = at(t0);
      const [x1, y1] = at(t1);
      const h0 = half(t0);
      const h1 = half(t1);
      this.quad(kind, [x0 - h0, y0, -1, v(t0), 1], [x0 + h0, y0, 1, v(t0), 1], [x1 + h1, y1, 1, v(t1), 1], [x1 - h1, y1, -1, v(t1), 1]);
    }
  }

  /** A cone of light falling from a cap's gills, `top` wide at the gills and `bottom` wide `length` below. */
  cone(x: number, y: number, top: number, bottom: number, length: number, lean: number): void {
    const steps = 6;
    const row = (t: number) => {
      const half = top + (bottom - top) * t;
      const cx = x + lean * t * length;
      return [cx - half, y - t * length, cx + half, y - t * length] as const;
    };
    for (let i = 0; i < steps; i++) {
      const t0 = i / steps;
      const t1 = (i + 1) / steps;
      const [ax, ay, bx, by] = row(t0);
      const [cx, cy, dx, dy] = row(t1);
      this.spill.push(ax, ay, -1, t0, bx, by, 1, t0, dx, dy, 1, t1, ax, ay, -1, t0, dx, dy, 1, t1, cx, cy, -1, t1);
    }
  }
}
