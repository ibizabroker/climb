import { describe, expect, it } from 'vitest';
import { contactsAt, moveAndCollide } from './collide';
import type { Body, Rect, Vec2 } from './types';

const BODY: Body = { halfWidth: 0.375, height: 0.875 };
const NO_CORRECTION = 0;

function isInside(pos: Vec2, solids: readonly Rect[]): boolean {
  return solids.some(
    (s) =>
      pos.x + BODY.halfWidth > s.left &&
      pos.x - BODY.halfWidth < s.right &&
      pos.y + BODY.height > s.bottom &&
      pos.y < s.top,
  );
}

describe('moveAndCollide', () => {
  it('stops a body that moves 3 tiles in one step at a 1-tile wall', () => {
    const wall: Rect = { left: 4, bottom: 0, right: 5, top: 3 };
    const moved = moveAndCollide({ x: 2, y: 1 }, BODY, { x: 3, y: 0 }, [wall], NO_CORRECTION);

    expect(moved.pos).toEqual({ x: 4 - BODY.halfWidth, y: 1 });
    expect(moved.contacts.right).toBe(true);
  });

  it('stops a body that moves 3 tiles left or down in one step', () => {
    const wall: Rect = { left: 4, bottom: 0, right: 5, top: 3 };
    const left = moveAndCollide({ x: 7, y: 1 }, BODY, { x: -3, y: 0 }, [wall], NO_CORRECTION);
    expect(left.pos).toEqual({ x: 5 + BODY.halfWidth, y: 1 });
    expect(left.contacts.left).toBe(true);

    const floor: Rect = { left: 0, bottom: 0, right: 10, top: 1 };
    const down = moveAndCollide({ x: 5, y: 3 }, BODY, { x: 0, y: -3 }, [floor], NO_CORRECTION);
    expect(down.pos).toEqual({ x: 5, y: 1 });
    expect(down.contacts.below).toBe(true);
  });

  it('stops at a wall even when the move would end clear on the far side', () => {
    const wall: Rect = { left: 4, bottom: 0, right: 5, top: 3 };
    const right = moveAndCollide({ x: 2.5, y: 1 }, BODY, { x: 3, y: 0 }, [wall], NO_CORRECTION);
    expect(right.pos).toEqual({ x: 4 - BODY.halfWidth, y: 1 });
    expect(right.contacts.right).toBe(true);

    const left = moveAndCollide({ x: 6.5, y: 1 }, BODY, { x: -3, y: 0 }, [wall], NO_CORRECTION);
    expect(left.pos).toEqual({ x: 5 + BODY.halfWidth, y: 1 });
    expect(left.contacts.left).toBe(true);

    const floor: Rect = { left: 0, bottom: 0, right: 10, top: 1 };
    const down = moveAndCollide({ x: 5, y: 2 }, BODY, { x: 0, y: -3 }, [floor], NO_CORRECTION);
    expect(down.pos).toEqual({ x: 5, y: 1 });
    expect(down.contacts.below).toBe(true);

    const up = moveAndCollide({ x: 5, y: -2 }, BODY, { x: 0, y: 3 }, [floor], NO_CORRECTION);
    expect(up.pos).toEqual({ x: 5, y: 0 - BODY.height });
    expect(up.contacts.above).toBe(true);
  });

  it('moves freely when nothing is in the way', () => {
    const moved = moveAndCollide({ x: 2, y: 1 }, BODY, { x: 0.5, y: 0.25 }, [], NO_CORRECTION);
    expect(moved.pos).toEqual({ x: 2.5, y: 1.25 });
    expect(moved.contacts).toEqual({ below: false, above: false, left: false, right: false });
  });

  it('walks across the seam between two floor rects without catching', () => {
    const floor: Rect[] = [
      { left: 0, bottom: 0, right: 5, top: 1 },
      { left: 5, bottom: 0, right: 10, top: 1 },
    ];
    let pos: Vec2 = { x: 4, y: 1 };
    for (let i = 0; i < 20; i++) {
      const moved = moveAndCollide(pos, BODY, { x: 0.1, y: -0.01 }, floor, NO_CORRECTION);
      expect(moved.contacts.below).toBe(true);
      expect(moved.contacts.right).toBe(false);
      pos = moved.pos;
    }
    expect(pos.x).toBeCloseTo(6, 9);
    expect(pos.y).toBe(1);
  });

  it('slides down the seam between two stacked wall rects without catching', () => {
    const wall: Rect[] = [
      { left: 5, bottom: 0, right: 6, top: 4 },
      { left: 5, bottom: 4, right: 6, top: 8 },
    ];
    let pos: Vec2 = { x: 5 - BODY.halfWidth, y: 6 };
    for (let i = 0; i < 30; i++) {
      pos = moveAndCollide(pos, BODY, { x: 0.05, y: -0.1 }, wall, NO_CORRECTION).pos;
    }
    expect(pos.x).toBe(5 - BODY.halfWidth);
    expect(pos.y).toBeCloseTo(3, 9);
  });

  it('stops a rising body at a ceiling and reports the contact', () => {
    const ceiling: Rect = { left: 0, bottom: 3, right: 10, top: 4 };
    const moved = moveAndCollide({ x: 5, y: 1 }, BODY, { x: 0, y: 2 }, [ceiling], 0.25);
    expect(moved.pos).toEqual({ x: 5, y: 3 - BODY.height });
    expect(moved.contacts.above).toBe(true);
  });

  it('falls past a platform edge the body only touches', () => {
    const platform: Rect = { left: 0, bottom: 0, right: 5, top: 1 };
    const pos = { x: 5 + BODY.halfWidth, y: 1 };
    expect(contactsAt(pos, BODY, [platform]).below).toBe(false);
    const moved = moveAndCollide(pos, BODY, { x: 0, y: -0.5 }, [platform], NO_CORRECTION);
    expect(moved.pos.y).toBe(0.5);
  });
});

describe('corner correction', () => {
  const ledge: Rect = { left: 5, bottom: 3, right: 9, top: 4 };
  const underLedge = 3 - BODY.height;
  const feetXWithOverlap = (overlap: number) => ledge.left - BODY.halfWidth + overlap;

  it('nudges a rising body past a corner it overlaps by less than the width', () => {
    const start = { x: feetXWithOverlap(0.2), y: 1 };
    const moved = moveAndCollide(start, BODY, { x: 0, y: 2 }, [ledge], 0.25);
    expect(moved.pos).toEqual({ x: ledge.left - BODY.halfWidth, y: 3 });
  });

  it('stops a rising body that overlaps the corner by more than the width', () => {
    const start = { x: feetXWithOverlap(0.3), y: 1 };
    const moved = moveAndCollide(start, BODY, { x: 0, y: 2 }, [ledge], 0.25);
    expect(moved.pos).toEqual({ x: start.x, y: underLedge });
    expect(moved.contacts.above).toBe(true);
  });

  it('nudges right past the right corner', () => {
    const start = { x: ledge.right + BODY.halfWidth - 0.2, y: 1 };
    const moved = moveAndCollide(start, BODY, { x: 0, y: 2 }, [ledge], 0.25);
    expect(moved.pos).toEqual({ x: ledge.right + BODY.halfWidth, y: 3 });
  });

  it('does not nudge against the horizontal motion', () => {
    const start = { x: feetXWithOverlap(0.1), y: 1 };
    const moved = moveAndCollide(start, BODY, { x: 0.05, y: 2 }, [ledge], 0.25);
    expect(moved.pos.y).toBe(underLedge);
  });

  it('does not nudge into another solid', () => {
    const pillar: Rect = { left: 3, bottom: 0, right: 4.35, top: 6 };
    const start = { x: feetXWithOverlap(0.2), y: 1 };
    const moved = moveAndCollide(start, BODY, { x: 0, y: 2 }, [ledge, pillar], 0.25);
    expect(moved.pos).toEqual({ x: start.x, y: underLedge });
  });

  it('clears two abutting ceiling rects as one ledge', () => {
    const split: Rect[] = [
      { left: 5, bottom: 3, right: 5.1, top: 4 },
      { left: 5.1, bottom: 3, right: 9, top: 4 },
    ];
    const start = { x: feetXWithOverlap(0.2), y: 1 };
    const moved = moveAndCollide(start, BODY, { x: 0, y: 2 }, split, 0.25);
    expect(moved.pos).toEqual({ x: 5 - BODY.halfWidth, y: 3 });
  });
});

describe('moveAndCollide under random motion', () => {
  it('never ends inside a solid', () => {
    const solids: Rect[] = [
      { left: 0, bottom: 0, right: 12, top: 1 },
      { left: 0, bottom: 1, right: 1, top: 12 },
      { left: 11, bottom: 1, right: 12, top: 12 },
      { left: 0, bottom: 11, right: 12, top: 12 },
      { left: 4, bottom: 3, right: 7, top: 4 },
      { left: 7, bottom: 3, right: 8, top: 7 },
      { left: 2, bottom: 6, right: 4, top: 6.5 },
    ];
    let seed = 42;
    const random = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };

    let pos: Vec2 = { x: 2, y: 1 };
    for (let i = 0; i < 20000; i++) {
      const delta = { x: (random() - 0.5) * 3, y: (random() - 0.5) * 3 };
      pos = moveAndCollide(pos, BODY, delta, solids, 0.25).pos;
      if (isInside(pos, solids)) throw new Error(`inside a solid after move ${i}`);
    }
    expect(pos.x).toBeGreaterThan(1);
    expect(pos.x).toBeLessThan(11);
  });
});
