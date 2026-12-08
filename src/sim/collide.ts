import type { Body, Contacts, Player, Rect, Side, Vec2 } from './types';

export interface MoveResult {
  readonly pos: Vec2;
  readonly contacts: Contacts;
}

const grownLeft = (s: Rect, body: Body) => s.left - body.halfWidth;
const grownRight = (s: Rect, body: Body) => s.right + body.halfWidth;
const grownBottom = (s: Rect, body: Body) => s.bottom - body.height;

function inRow(s: Rect, y: number, body: Body): boolean {
  return grownBottom(s, body) < y && y < s.top;
}

function inColumn(s: Rect, x: number, body: Body): boolean {
  return grownLeft(s, body) < x && x < grownRight(s, body);
}

function sweepX(x: number, y: number, toX: number, body: Body, solids: readonly Rect[]): number {
  let stop = toX;
  for (const s of solids) {
    if (!inRow(s, y, body)) continue;
    if (toX > x) {
      const edge = grownLeft(s, body);
      if (edge >= x && edge < stop) stop = edge;
    } else if (toX < x) {
      const edge = grownRight(s, body);
      if (edge <= x && edge > stop) stop = edge;
    }
  }
  return stop;
}

function sweepY(x: number, y: number, toY: number, body: Body, solids: readonly Rect[]): number {
  let stop = toY;
  for (const s of solids) {
    if (!inColumn(s, x, body)) continue;
    if (toY > y) {
      const edge = grownBottom(s, body);
      if (edge >= y && edge < stop) stop = edge;
    } else if (toY < y) {
      const edge = s.top;
      if (edge <= y && edge > stop) stop = edge;
    }
  }
  return stop;
}

function correctCorner(
  x: number,
  y: number,
  toY: number,
  dx: number,
  body: Body,
  solids: readonly Rect[],
  cornerCorrection: number,
): Vec2 | null {
  let clearLeft = x;
  let clearRight = x;
  for (const s of solids) {
    if (!inColumn(s, x, body) || grownBottom(s, body) !== y) continue;
    clearLeft = Math.min(clearLeft, grownLeft(s, body));
    clearRight = Math.max(clearRight, grownRight(s, body));
  }

  const left = dx <= 0 ? clearLeft : null;
  const right = dx >= 0 ? clearRight : null;
  const nearestFirst =
    left !== null && right !== null && right - x < x - left ? [right, left] : [left, right];

  for (const target of nearestFirst) {
    if (target === null || Math.abs(target - x) > cornerCorrection) continue;
    if (sweepX(x, y, target, body, solids) !== target) continue;
    const risen = sweepY(target, y, toY, body, solids);
    if (risen > y) return { x: target, y: risen };
  }
  return null;
}

/** Moves the body sideways by `dx` as `moveAndCollide` does with no rise or fall, and works out no contacts. */
export function moveAcross(pos: Vec2, body: Body, dx: number, solids: readonly Rect[]): Vec2 {
  return { x: sweepX(pos.x, pos.y, pos.x + dx, body, solids), y: pos.y };
}

/**
 * Moves the body by `delta`, x first and then y. Each axis sweeps the whole
 * displacement to the nearest face ahead, so no speed tunnels through a solid.
 * The body must not start inside a solid, and it never ends inside one.
 */
export function moveAndCollide(
  pos: Vec2,
  body: Body,
  delta: Vec2,
  solids: readonly Rect[],
  cornerCorrection: number,
): MoveResult {
  const x = sweepX(pos.x, pos.y, pos.x + delta.x, body, solids);
  const toY = pos.y + delta.y;
  const y = sweepY(x, pos.y, toY, body, solids);

  const hitCeiling = delta.y > 0 && y < toY;
  const corrected = hitCeiling
    ? correctCorner(x, y, toY, delta.x, body, solids, cornerCorrection)
    : null;
  const next = corrected ?? { x, y };
  return { pos: next, contacts: contactsAt(next, body, solids) };
}

export function overlapsSolid(pos: Vec2, body: Body, solids: readonly Rect[]): boolean {
  return solids.some((s) => inColumn(s, pos.x, body) && inRow(s, pos.y, body));
}

/** The faces the body rests against at `pos`. */
/** Whether the body rests on top of `s`. Unlike `contactsAt`, it takes one rect, so a caller allocates no list. */
export function isOnTop(pos: Vec2, body: Body, s: Rect): boolean {
  return pos.y === s.top && inColumn(s, pos.x, body);
}

export function contactsAt(pos: Vec2, body: Body, solids: readonly Rect[]): Contacts {
  let below = false;
  let above = false;
  let left = false;
  let right = false;
  for (const s of solids) {
    if (inColumn(s, pos.x, body)) {
      if (pos.y === s.top) below = true;
      if (pos.y === grownBottom(s, body)) above = true;
    }
    if (inRow(s, pos.y, body)) {
      if (pos.x === grownRight(s, body)) left = true;
      if (pos.x === grownLeft(s, body)) right = true;
    }
  }
  return { below, above, left, right };
}

/** Whether a face the body rests against stops a move along `aim`. A move along a face is not stopped. */
export function isStopped(contacts: Contacts, aim: Vec2): boolean {
  return (aim.x > 0 && contacts.right) || (aim.x < 0 && contacts.left) || (aim.y > 0 && contacts.above) || (aim.y < 0 && contacts.below);
}

/** Whether a wall face on `side` is level with the body and at most `reach` away from it. */
export function isBesideWall(
  pos: Vec2,
  body: Body,
  solids: readonly Rect[],
  side: Side,
  reach: number,
): boolean {
  return solids.some((s) => {
    if (!inRow(s, pos.y, body)) return false;
    const gap = side === 1 ? grownLeft(s, body) - pos.x : pos.x - grownRight(s, body);
    return gap >= 0 && gap <= reach;
  });
}

const NO_CONTACTS: Contacts = { below: false, above: false, left: false, right: false };

/**
 * The faces the player touched as the step ended, and only those it bore on: the floor under a grounded or
 * jumping player, and the wall a wall slide or a wall jump leaves. A buffered jump fires on the step that
 * lands, and a wall jump on the step that touches, so the mode alone never shows either contact.
 */
export function touchedAt(player: Player, body: Body, solids: readonly Rect[]): Contacts {
  const { mode } = player;
  const wall = (side: Side, contacts: Contacts): Contacts => (side === 1 ? { ...NO_CONTACTS, right: contacts.right } : { ...NO_CONTACTS, left: contacts.left });
  if (mode.kind === 'wallSlide') return wall(mode.side, contactsAt(player.pos, body, solids));
  if (mode.kind === 'grounded' || (mode.kind === 'dash' && mode.sinceGround === 0)) return { ...NO_CONTACTS, below: contactsAt(player.pos, body, solids).below };
  if (mode.kind !== 'airborne' || mode.steps !== 0) return NO_CONTACTS;
  if (mode.origin.via === 'jump') return { ...NO_CONTACTS, below: contactsAt(player.pos, body, solids).below };
  if (mode.origin.via === 'wallJump') return wall(mode.origin.from, contactsAt(player.pos, body, solids));
  return NO_CONTACTS;
}
