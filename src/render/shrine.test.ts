import { Mesh, type ShaderMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { POWER_SHRINE_REACH } from '../sim/dash';
import { createShrines, drawnShrine } from './shrine';

const SHRINE = { kind: 'power', power: 'dash', base: { x: 2, y: 1 } } as const;
const TAKEN = { dash: true, glide: false, sling: false };
const WAITING = { dash: false, glide: false, sling: false };

function charge(shrines: ReturnType<typeof createShrines>): number {
  const mesh = shrines.object.getObjectByName('shrine-0');
  if (!(mesh instanceof Mesh)) throw new Error('no shrine mesh');
  return (mesh.material as ShaderMaterial).uniforms.charge!.value as number;
}

/** The charge after `seconds` of frames `fps` apart, from a waiting shrine whose power is then taken. */
function afterTaking(seconds: number, fps: number): number {
  const shrines = createShrines([SHRINE]);
  shrines.frame(WAITING, 0, 0, 0);
  for (let i = 1; i <= seconds * fps; i++) shrines.frame(TAKEN, 0, 0, i / fps);
  return charge(shrines);
}

describe('createShrines', () => {
  it('draws a shrine taken before the first frame already dim', () => {
    const shrines = createShrines([SHRINE]);
    shrines.frame(TAKEN, 0, 0, 5);
    expect(charge(shrines)).toBe(0.15);
  });

  it('dims a shrine as it is taken at the same pace at any frame rate', () => {
    expect(afterTaking(0.5, 30)).toBeCloseTo(afterTaking(0.5, 144), 9);
    expect(afterTaking(0.5, 60)).toBeLessThan(0.5);
    expect(afterTaking(0.5, 60)).toBeGreaterThan(0.15);
  });

  it('snaps to the run a placed player starts', () => {
    const shrines = createShrines([SHRINE]);
    shrines.frame(WAITING, 0, 0, 0);
    shrines.snap();
    shrines.frame(TAKEN, 0, 0, 0.01);
    expect(charge(shrines)).toBe(0.15);
    expect(shrines.object.getObjectByName('spore')!.visible).toBe(false);
  });
});

describe('drawnShrine', () => {
  it('is the reach the sim grants the power within, to a twentieth of a tile on each side', () => {
    const drawn = drawnShrine();
    for (const side of ['left', 'bottom', 'right', 'top'] as const) expect(POWER_SHRINE_REACH[side], side).toBeCloseTo(drawn[side], 1);
  });
});
