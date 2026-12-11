// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_BINDINGS, rebind } from '../input/bindings';
import type { RunEvent } from '../sim/events';
import { cardKeys, CARD_LOCK_MS, closesCard, createAbilityCard, powerToTeach, type AbilityCard } from './ability-card';

const press = (code: string, extra: Partial<KeyboardEventInit> = {}) => ({ code, repeat: false, metaKey: false, ctrlKey: false, altKey: false, ...extra });

describe('cardKeys', () => {
  it('shows the first two keys of the power, not all four of Jump', () => {
    expect(cardKeys('dash', DEFAULT_BINDINGS)).toEqual(['KeyX', 'KeyJ']);
    expect(cardKeys('glide', DEFAULT_BINDINGS)).toEqual(['Space', 'ArrowUp']);
  });

  it('reads the keys as the player has rebound them', () => {
    const bound = rebind(rebind(DEFAULT_BINDINGS, 'dash', 0, 'KeyK'), 'jump', 0, 'KeyV');
    expect(cardKeys('dash', bound)).toEqual(['KeyK', 'KeyJ']);
    expect(cardKeys('glide', bound)[0]).toBe('KeyV');
  });
});

describe('powerToTeach', () => {
  const unlocked = (power: 'dash' | 'glide'): RunEvent => ({ kind: 'powerUnlocked', power });

  it('names a power the card has not taught on this climb', () => {
    expect(powerToTeach([unlocked('dash')], new Set())).toBe('dash');
    expect(powerToTeach([{ kind: 'respawned' } as RunEvent, unlocked('glide')], new Set(['dash']))).toBe('glide');
  });

  it('teaches a power once, and stays quiet for other events', () => {
    expect(powerToTeach([unlocked('dash')], new Set(['dash']))).toBeNull();
    expect(powerToTeach([], new Set())).toBeNull();
  });
});

describe('closesCard', () => {
  it("closes on the power's own keys, whichever the player bound", () => {
    expect(closesCard('dash', DEFAULT_BINDINGS, press('KeyX'))).toBe(true);
    expect(closesCard('dash', DEFAULT_BINDINGS, press('KeyJ'))).toBe(true);
    expect(closesCard('glide', DEFAULT_BINDINGS, press('KeyW'))).toBe(true);
    const bound = rebind(DEFAULT_BINDINGS, 'dash', 0, 'KeyK');
    expect(closesCard('dash', bound, press('KeyK'))).toBe(true);
    expect(closesCard('dash', bound, press('KeyX'))).toBe(false);
  });

  it('closes on Escape, and not on another action, a held key or a chord', () => {
    expect(closesCard('dash', DEFAULT_BINDINGS, press('Escape'))).toBe(true);
    expect(closesCard('dash', DEFAULT_BINDINGS, press('Space'))).toBe(false);
    expect(closesCard('glide', DEFAULT_BINDINGS, press('KeyX'))).toBe(false);
    expect(closesCard('dash', DEFAULT_BINDINGS, press('KeyX', { repeat: true }))).toBe(false);
    expect(closesCard('dash', DEFAULT_BINDINGS, press('KeyX', { metaKey: true }))).toBe(false);
  });
});

describe('the card', () => {
  let clock = 0;
  let dismissed = 0;
  let card: AbilityCard;
  let root: HTMLElement;
  let heard = 0;

  beforeEach(() => {
    if (!root) {
      root = document.createElement('div');
      document.body.append(root);
      card = createAbilityCard(root, () => DEFAULT_BINDINGS, () => void (dismissed += 1), () => clock);
      window.addEventListener('keydown', () => void (heard += 1));
    }
    card.hide();
    clock = 0;
    dismissed = 0;
    heard = 0;
  });

  const key = (code: string): KeyboardEvent => {
    const event = new KeyboardEvent('keydown', { code, cancelable: true });
    window.dispatchEvent(event);
    return event;
  };

  it("draws the player's own caps, and the on-screen button on a touch screen", () => {
    card.show('dash', false);
    expect([...root.querySelectorAll<HTMLElement>('.menu-keycap')].map((cap) => cap.dataset.code)).toEqual(['KeyX', 'KeyJ']);
    card.show('dash', true);
    expect(root.querySelectorAll('.menu-keycap').length).toBe(0);
    expect(root.querySelectorAll('.power-button').length).toBe(1);
  });

  it('puts "or" between neighbouring caps, so they read as alternatives, and none beside a lone cap or a button', () => {
    const how = () => [...root.querySelectorAll('.power-how > *')].map((el) => (el.classList.contains('power-or') ? el.textContent : el.className));
    card.show('dash', false);
    expect(how()).toEqual(['menu-keycap', 'or', 'menu-keycap']);
    card.show('dash', true);
    expect(how()).toEqual(['power-button']);
  });

  it('shows no "or" when only one key is bound', () => {
    const lone = document.createElement('div');
    const one = createAbilityCard(lone, () => ({ ...DEFAULT_BINDINGS, dash: ['KeyX'] }), () => {}, () => clock);
    one.show('dash', false);
    expect(lone.querySelectorAll('.menu-keycap').length).toBe(1);
    expect(lone.querySelectorAll('.power-or').length).toBe(0);
    one.hide();
  });

  it('shows a glide as a hold and a dash as a tap', () => {
    card.show('glide', false);
    expect(root.querySelectorAll('.power-hold').length).toBe(1);
    card.show('dash', false);
    expect(root.querySelectorAll('.power-hold').length).toBe(0);
  });

  it('closes on the power key after its lock and spends the press, so the climb never hears it', () => {
    card.show('dash', false);
    clock = CARD_LOCK_MS;
    const event = key('KeyX');
    expect(dismissed).toBe(1);
    expect(event.defaultPrevented).toBe(true);
    expect(heard).toBe(0);
  });

  it('ignores the press already in the hand when it opens, and any other key, which it still spends', () => {
    card.show('dash', false);
    key('KeyX');
    clock = CARD_LOCK_MS;
    key('Space');
    expect(dismissed).toBe(0);
    expect(heard).toBe(0);
  });

  it('lets keys through once hidden', () => {
    card.show('dash', false);
    card.hide();
    key('KeyX');
    expect(dismissed).toBe(0);
    expect(heard).toBe(1);
  });

  it('closes on a tap that begins and ends on the card after its lock, and not on a lift that began elsewhere', () => {
    card.show('glide', true);
    const panel = root.querySelector('.power-card');
    clock = CARD_LOCK_MS;
    panel?.dispatchEvent(new Event('pointerup', { bubbles: true, cancelable: true }));
    expect(dismissed).toBe(0);
    panel?.dispatchEvent(new Event('pointerdown', { bubbles: true, cancelable: true }));
    panel?.dispatchEvent(new Event('pointerup', { bubbles: true, cancelable: true }));
    expect(dismissed).toBe(1);
  });
});
