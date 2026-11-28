// 2D affine maps as SVG writes them: [a, b, c, d, e, f] maps (x, y) to (a x + c y + e, b x + d y + f).

export const IDENTITY = [1, 0, 0, 1, 0, 0];

/** m after n: applies n first. */
export function multiply(m, n) {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}

/** An SVG transform list as one affine [a, b, c, d, e, f]. */
export function parseTransform(text) {
  let map = IDENTITY;
  for (const [, name, args] of text.matchAll(/(\w+)\(([^)]*)\)/g)) {
    const [p, q, r] = args.trim().split(/[\s,]+/).map(Number);
    if (name === 'translate') map = multiply(map, [1, 0, 0, 1, p, q ?? 0]);
    else if (name === 'scale') map = multiply(map, [p, 0, 0, q ?? p, 0, 0]);
    else if (name === 'rotate') {
      const [cos, sin, cx, cy] = [Math.cos((p * Math.PI) / 180), Math.sin((p * Math.PI) / 180), q ?? 0, r ?? 0];
      map = multiply(map, [cos, sin, -sin, cos, cx - cos * cx + sin * cy, cy - sin * cx - cos * cy]);
    } else throw new Error(`unsupported transform ${name}`);
  }
  return map;
}
