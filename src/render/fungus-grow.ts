import { PART, type Point, type Shapes } from './fungus-shapes';

type Random = () => number;

/** A thread of hyphae hanging from a point, swaying, with a glowing bead at its tip. */
export function thread(out: Shapes, random: Random, x: number, y: number, length: number, width: number): void {
  const sway = (random() - 0.5) * 0.6;
  const at = (t: number): Point => [x + sway * t * t * length * 0.3 + Math.sin(t * 5 + x) * 0.15, y - t * length];
  out.strip(PART.thread, at, (t) => width * (1 - t * 0.6), (t) => t, Math.max(3, Math.round(length / 0.9)));
  const [tx, ty] = at(1);
  out.sector(PART.bead, tx, ty, width * 2.6, width * 3.2, 0, Math.PI * 2, 8);
}

/** Cap profiles: dome height and squareness as fractions of the radius, rim flare, and a bump at the crown. */
const PROFILES = [
  { height: 0.55, power: 2.2, flare: 0.08, bump: 0 },
  { height: 0.22, power: 3.5, flare: 0.02, bump: 0.12 },
  { height: 0.95, power: 1.5, flare: 0.22, bump: 0 },
  { height: 0.4, power: 1.2, flare: 0.05, bump: 0.05 },
  { height: 0.7, power: 2.8, flare: -0.06, bump: 0 },
] as const;

/**
 * A cap seen from a little below: gills converging on the stipe, the dome over them with warts or glowing
 * spots, a cone of light cast below, and threads hanging from the rim.
 */
export function cap(out: Shapes, random: Random, x: number, y: number, radius: number, threads: boolean): void {
  out.seed = random();
  out.size = radius;
  const profile = PROFILES[Math.floor(random() * PROFILES.length)] ?? PROFILES[0];
  const height = radius * profile.height * (0.8 + random() * 0.4);
  const flare = radius * profile.flare;
  const under = radius * (0.18 + random() * 0.1);
  const gy = y - flare * 0.5;
  out.cone(x, gy - under * 0.5, radius * 0.8, radius * 1.6, radius * (2 + random() * 1.4), (random() - 0.5) * 0.4);
  out.sector(PART.gill, x, gy, radius, under, Math.PI, Math.PI * 2, 24);
  const top = (u: number): Point => {
    const a = Math.abs(u);
    const dome = height * Math.pow(Math.max(0, 1 - Math.pow(a, profile.power)), 1 / profile.power);
    return [x + u * radius, y + dome + radius * profile.bump * Math.exp(-u * u * 30) - flare * Math.pow(a, 6)];
  };
  const local = ([px, py]: Point, edge: number) => [px, py, (px - x) / radius, (py - y) / height, edge] as const;
  const steps = Math.max(28, Math.round(radius * 4));
  for (let i = 0; i < steps; i++) {
    out.tri(PART.cap, [x, y, 0, 0, 0], local(top(-1 + (2 * i) / steps), 1), local(top(-1 + (2 * (i + 1)) / steps), 1));
  }
  const lip = under * 0.14;
  out.quad(PART.cap, local(top(-1), 1), local([x - radius * 0.97, gy - lip], 0), local([x + radius * 0.97, gy - lip], 0), local(top(1), 1));
  const warts = random();
  if (warts < 0.35) {
    for (let i = 0; i < 10 + random() * 16; i++) {
      const u = (random() * 2 - 1) * 0.85;
      const [sx, sy] = top(u);
      const s = radius * (0.025 + random() * 0.035);
      out.sector(PART.wart, sx, sy - (sy - y) * random() * 0.8 - s, s * 1.3, s, 0, Math.PI * 2, 8);
    }
  } else if (warts < 0.6) {
    for (let i = 0; i < 2 + random() * 5; i++) {
      const u = (random() * 2 - 1) * 0.75;
      const [sx, sy] = top(u);
      const s = radius * (0.03 + random() * 0.04);
      out.sector(PART.bead, sx, sy - (sy - y) * (0.2 + random() * 0.5), s * 1.5, s, 0, Math.PI * 2, 10);
    }
  }
  if (!threads) return;
  for (let i = 0; i < 1 + random() * 4; i++) {
    const t = random() * 1.8 - 0.9;
    thread(out, random, x + t * radius, gy - Math.sqrt(1 - t * t) * under * 0.9, Math.min(9, radius * (0.3 + random() * 1.2)), Math.max(0.04, radius * 0.01));
  }
}

/** Brackets stacked up the side of a stalk, each a half disc with growth zones on top and glowing pores beneath. */
export function brackets(out: Shapes, random: Random, x: number, y: number, side: number, size: number): void {
  const from = side > 0 ? -Math.PI / 2 : Math.PI / 2;
  for (let i = 0; i < 1 + random() * (size > 2 ? 0.6 : 1.3); i++) {
    out.seed = random();
    out.size = size;
    const s = size * (1 - i * 0.3);
    const by = y + i * size * 0.45;
    out.sector(PART.pores, x, by - s * 0.05, s * 0.96, s * 0.12, side > 0 ? Math.PI * 1.5 : Math.PI, side > 0 ? Math.PI * 2 : Math.PI * 1.5, 8);
    out.sector(PART.shelf, x, by, s, s * 0.45, from, from + Math.PI, 14);
  }
}

/**
 * The edge of a giant stalk too near to see whole: ridged, brackets stepping up it, threads hanging, and now
 * and then the gills of a giant cap beside it reaching into view.
 */
export function stalkWall(out: Shapes, random: Random, x: number, side: number, bottom: number, top: number, width: number): void {
  const caps: number[] = [];
  for (let y = bottom + 40 + random() * 50; y < top; y += 70 + random() * 50) caps.push(y);
  const below = (y: number) => (caps.find((capY) => capY > y) ?? y + 200) - y;
  // Now and then the stalk leans out of the frame, the two sides out of step, so the column is rarely framed on both sides.
  const away = (y: number) => Math.max(0, Math.sin(y * 0.04 + (side > 0 ? 0 : Math.PI))) ** 2 * 16;
  const edge = (y: number) => x + side * (Math.sin(y * 0.031) * width * 1.4 + Math.sin(y * 0.13 + x) * width * 0.2 + away(y));
  const thick = (y: number) => width * (2.8 + 1.2 * Math.sin(y * 0.023 + 1));
  out.seed = random();
  out.size = width * 3;
  for (let y = bottom; y < top; y += 2) {
    const row = (v: number) => [[edge(v), v, 1, below(v), 1], [edge(v) + side * thick(v), v, -1, below(v), 0]] as const;
    const [a, b] = row(y);
    const [d, c] = row(y + 2);
    out.quad(PART.stipe, a, b, c, d);
  }
  for (let y = bottom + random() * 6; y < top; y += 10 + random() * 16) {
    const size = width * (0.6 + random() * 1.1);
    brackets(out, random, edge(y) + side * size * 0.2, y, -side, size);
    for (let t = 0; t < random() * 3; t++) {
      thread(out, random, edge(y) - side * size * (0.2 + random() * 0.7), y - size * 0.12, 1 + random() * 5, 0.045);
    }
  }
  for (const capY of caps) {
    const radius = 8 + random() * 5;
    cap(out, random, edge(capY) + side * radius * 0.7, capY, radius, true);
  }
}
