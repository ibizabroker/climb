// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createCards, END_CARD_LOCK_MS, type Cards } from './cards';

let root: HTMLElement;
let clock = 0;
let dismissed = 0;
let cards: Cards;

beforeEach(() => {
  clock = 0;
  dismissed = 0;
  root = document.createElement('div');
  document.body.append(root);
  cards = createCards(root, () => void (dismissed += 1), () => clock);
  cards.showEndCard({ steps: 120, biomes: [], seeds: [true], best: false, crowned: false });
  clock = END_CARD_LOCK_MS;
});

afterEach(() => {
  // Its window listeners outlive the test, and an open card would take the next test's input first.
  cards.hideEndCard();
  root.remove();
});

const key = (init: KeyboardEventInit) => window.dispatchEvent(new KeyboardEvent('keydown', { cancelable: true, ...init }));
const pointer = (type: 'pointerdown' | 'pointerup') => window.dispatchEvent(new Event(type, { cancelable: true }));

describe('the end card', () => {
  it("shows a whole climb's total and each biome's share of it", () => {
    const biomes = [{ name: 'Biome 1', steps: 120 }, { name: 'Biome 2', steps: 432_000 }];
    cards.showEndCard({ steps: 432_120, biomes, seeds: [], best: false, crowned: true });
    expect(root.querySelector('.card-time')!.textContent).toBe('1:00:01.0');
    expect([...root.querySelectorAll('.card-biomes div')].map((row) => row.textContent)).toEqual(['Biome 10:01.0', 'Biome 21:00:00.0']);
  });

  it('closes on a key press after its lock, so nothing opened after it shows it through', () => {
    key({ key: ' ' });
    expect(dismissed).toBe(1);
    expect(root.querySelector<HTMLElement>('.card-end')!.hidden).toBe(true);
  });

  it('ignores a held key and bare modifier keys', () => {
    key({ key: ' ', repeat: true });
    for (const name of ['Meta', 'Alt', 'Control', 'Shift']) key({ key: name });
    expect(dismissed).toBe(0);
  });

  it('closes on the lift of a tap and swallows the click that follows it', () => {
    const title = document.createElement('button');
    const pressed = vi.fn();
    title.addEventListener('click', pressed);
    document.body.append(title);
    pointer('pointerdown');
    expect(dismissed).toBe(0);
    pointer('pointerup');
    expect(dismissed).toBe(1);
    expect(root.querySelector<HTMLElement>('.card-end')!.hidden).toBe(true);
    title.click();
    title.click();
    expect(pressed).toHaveBeenCalledTimes(1);
    title.remove();
  });

  it('forgets a finger still down when a key closes it, so the next card does not close on that lift', () => {
    pointer('pointerdown');
    key({ key: ' ' });
    expect(dismissed).toBe(1);
    clock = 0;
    cards.showEndCard({ steps: 120, biomes: [], seeds: [], best: false, crowned: false });
    pointer('pointerup');
    expect(dismissed).toBe(1);
    expect(root.querySelector<HTMLElement>('.card-end')!.hidden).toBe(false);
  });

  it('does not close on a tap that began before its lock ended', () => {
    clock = 0;
    pointer('pointerdown');
    clock = END_CARD_LOCK_MS;
    pointer('pointerup');
    expect(dismissed).toBe(0);
  });
});

describe('the title card', () => {
  it('hides when asked', () => {
    cards.showTitleCard();
    const card = root.querySelector<HTMLElement>('.card-title')!;
    expect(card.hidden).toBe(false);
    cards.hideTitleCard();
    expect(card.hidden).toBe(true);
  });
});
