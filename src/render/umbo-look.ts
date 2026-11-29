import { UMBO } from '../art/umbo/spec';
import type { PartId } from '../rig/transforms';

/**
 * How Umbo is drawn against the glowing world. None of them make Umbo a light source: the world is the light,
 * and Umbo is the one who wakes it.
 */
export interface UmboLook {
  readonly name: 'ink' | 'spore' | 'cap';
  readonly palette: keyof typeof UMBO.palettes;
  /** Parts that glow and bloom. */
  readonly emissive: ReadonlySet<PartId>;
  /** How much the world's glow outlines Umbo's edges, 0 to 1. */
  readonly rim: number;
  /** How strongly and how wide, in blur steps, the emissive parts bloom. Small parts need more to read at desktop scale. */
  readonly bloom: { readonly strength: number; readonly spread: number };
  /** Umbo sheds glowing spores that drift and stick where it moves. */
  readonly spores: boolean;
}

/** Parts never drawn: they made Umbo read as a glowing spirit. */
export const HIDDEN: ReadonlySet<PartId> = new Set(['halo', 'core_glow']);

export const LOOKS: Readonly<Record<UmboLook['name'], UmboLook>> = {
  ink: { name: 'ink', palette: 'ink', emissive: new Set(['eye_near', 'eye_far']), rim: 0.9, bloom: { strength: 0.8, spread: 1 }, spores: false },
  spore: { name: 'spore', palette: 'spore', emissive: new Set(), rim: 0.35, bloom: { strength: 0, spread: 1 }, spores: true },
  cap: { name: 'cap', palette: 'cap', emissive: new Set(['cap_spots']), rim: 0.75, bloom: { strength: 3.2, spread: 1.7 }, spores: false },
};

/** The look a `?umbo=` value names, or cap for a missing or unknown name. */
export function lookNamed(name: string | null): UmboLook {
  return name !== null && Object.hasOwn(LOOKS, name) ? LOOKS[name as UmboLook['name']] : LOOKS.cap;
}
