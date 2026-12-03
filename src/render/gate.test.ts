import { Mesh, type ShaderMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { BIOME_1_BANDS } from './bands';
import { createGates } from './gate';
import { sharedUniforms } from './glsl';

const SHRINES = [
  { kind: 'power', power: 'dash', base: { x: 2, y: 1 } },
  { kind: 'crown', base: { x: 12.5, y: 697 } },
] as const;

const gatesOf = () => createGates(SHRINES, sharedUniforms(BIOME_1_BANDS));

/** Seconds since the gate woke, as its shader reads them. */
function woken(gates: ReturnType<typeof createGates>): number {
  const mesh = gates.object.children[0];
  if (!(mesh instanceof Mesh)) throw new Error('no gate mesh');
  return (mesh.material as ShaderMaterial).uniforms.woken!.value as number;
}

describe('createGates', () => {
  it('stands one gate at each crown shrine, and none at a power shrine', () => {
    const { object } = gatesOf();
    expect(object.children.map((gate) => [gate.position.x, gate.position.y])).toEqual([[12.5, 697]]);
  });

  it('rests until the run finishes, then wakes by the clock, at any frame rate', () => {
    for (const fps of [30, 144]) {
      const gates = gatesOf();
      gates.frame(false, 10);
      expect(woken(gates)).toBe(0);
      for (let i = 0; i <= fps / 2; i++) gates.frame(true, 20 + i / fps);
      expect(woken(gates)).toBeCloseTo(0.5, 9);
    }
  });

  it('stops counting once the gate is open', () => {
    const gates = gatesOf();
    gates.frame(false, 0);
    gates.frame(true, 1);
    gates.frame(true, 2);
    gates.frame(true, 90);
    const open = woken(gates);
    gates.frame(true, 500);
    expect(woken(gates)).toBe(open);
  });

  it('draws a run finished before the first frame already open', () => {
    const settled = gatesOf();
    settled.frame(false, 0);
    settled.frame(true, 1);
    settled.frame(true, 90);
    const first = gatesOf();
    first.frame(true, 7);
    expect(woken(first)).toBe(woken(settled));
  });

  it('closes again for a new run', () => {
    const gates = gatesOf();
    gates.frame(true, 1);
    gates.frame(false, 2);
    expect(woken(gates)).toBe(0);
  });
});
