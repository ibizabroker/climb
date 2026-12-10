import './ability-card.css';
import { buttonFor, keyCapText, PAUSE_ALWAYS, type Bindings, type KeyCode } from '../input/bindings';
import type { Button } from '../input/intents';
import type { Power } from '../level/entities';
import type { RunEvent } from '../sim/events';
import { iconSvg, type IconName } from './icons';

/** A press this soon after the card shows is the one that was already in the player's hand, not an answer to the card. */
export const CARD_LOCK_MS = 400;
/** How many of a button's keys the card shows: the first two are enough to find the button. */
const KEYS_SHOWN = 2;
/** A tap's click arrives within this long of its lift; one that never comes stops being swallowed after it. */
const CLICK_GRACE_MS = 500;

interface PowerCard {
  /** The button the power is used with, and so the keys the card shows and the key that closes it. */
  readonly button: Button;
  readonly icon: IconName;
  /** A glide lasts as long as jump is held, so the card shows a hold and not a tap. */
  readonly hold: boolean;
}

export const POWER_CARDS: Readonly<Record<Power, PowerCard>> = {
  dash: { button: 'dash', icon: 'dash', hold: false },
  glide: { button: 'jump', icon: 'glide', hold: true },
};

/** The caps the card draws for `power`, from the keys as the player has them now. */
export const cardKeys = (power: Power, bindings: Bindings): readonly KeyCode[] => bindings[POWER_CARDS[power].button].slice(0, KEYS_SHOWN);

/** The first power an unlock event names that the card has not taught on this climb. */
export function powerToTeach(events: readonly RunEvent[], taught: ReadonlySet<Power>): Power | null {
  for (const event of events) if (event.kind === 'powerUnlocked' && !taught.has(event.power)) return event.power;
  return null;
}

/** A key press closes the card when it is the power's own key, or Escape, which always backs out. A held key repeating does not. */
export function closesCard(power: Power, bindings: Bindings, event: Pick<KeyboardEvent, 'code' | 'repeat' | 'metaKey' | 'ctrlKey' | 'altKey'>): boolean {
  if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return false;
  return event.code === PAUSE_ALWAYS || buttonFor(bindings, event.code) === POWER_CARDS[power].button;
}

/** Where the light sits over the page, in pixels from the page's top-left corner. */
export interface Light {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface AbilityCard {
  /** Opens the card for `power`, with the caps of the player's own keys, or the on-screen button on a touch screen. */
  readonly show: (power: Power, bindings: Bindings, touch: boolean) => void;
  readonly hide: () => void;
  /** Puts the pool of light where the demo plays. */
  readonly follow: (light: Light) => void;
  /** Whether the demo's key or button is down on this frame. */
  readonly setPressed: (down: boolean) => void;
}

const SPORES = 7;

function keyCap(code: KeyCode): HTMLElement {
  const cap = document.createElement('span');
  cap.className = 'menu-keycap';
  cap.dataset.code = code;
  cap.textContent = keyCapText(code);
  return cap;
}

/**
 * The card grows out of the shrine's light: the world dims around a bell of undimmed light where Umbo's own rig plays the
 * move, and under it sits a plate in the shrine's stalk colours with the keys. `onDismiss` runs on the power's key, on Escape,
 * or on a tap that begins and ends on the card, `CARD_LOCK_MS` after it shows. The key is spent on the card so the climb never hears it.
 */
export function createAbilityCard(root: HTMLElement, bindings: () => Bindings, onDismiss: () => void, now: () => number = () => performance.now()): AbilityCard {
  const card = document.createElement('div');
  card.className = 'power-card';
  card.hidden = true;
  const light = document.createElement('div');
  light.className = 'power-light';
  const plate = document.createElement('div');
  plate.className = 'power-plate';
  const spores = Array.from({ length: SPORES }, (_, i) => {
    const spore = document.createElement('i');
    spore.className = 'power-spore';
    spore.style.setProperty('--n', String(i));
    return spore;
  });
  card.append(light, ...spores, plate);
  root.append(card);

  let power: Power | null = null;
  let shownAt = Infinity;
  let pressed = false;
  const open = (): boolean => power !== null && now() - shownAt >= CARD_LOCK_MS;
  const spend = (event: Event): void => {
    event.stopImmediatePropagation();
    event.preventDefault();
  };

  window.addEventListener(
    'keydown',
    (event) => {
      if (power === null) return;
      if (!open() || !closesCard(power, bindings(), event)) return spend(event);
      spend(event);
      onDismiss();
    },
    { capture: true },
  );
  card.addEventListener('pointerdown', (event) => {
    pressed = open();
    event.preventDefault();
  });
  card.addEventListener('pointercancel', () => (pressed = false));
  card.addEventListener('pointerup', (event) => {
    if (!pressed) return;
    pressed = false;
    spend(event);
    const swallow = (click: Event): void => {
      spend(click);
      window.clearTimeout(timer);
      window.removeEventListener('click', swallow, true);
    };
    const timer = window.setTimeout(() => window.removeEventListener('click', swallow, true), CLICK_GRACE_MS);
    window.addEventListener('click', swallow, true);
    onDismiss();
  });

  return {
    show(next, keys, touch) {
      const { button, icon, hold } = POWER_CARDS[next];
      power = next;
      shownAt = now();
      card.dataset.power = next;
      plate.className = `power-plate${hold ? ' hold' : ''}`;
      plate.setAttribute('aria-label', next);
      const mark = document.createElement('div');
      mark.className = 'power-mark';
      mark.innerHTML = iconSvg(icon);
      const how = document.createElement('div');
      how.className = 'power-how';
      if (touch) {
        const press = document.createElement('div');
        press.className = 'power-button';
        press.innerHTML = iconSvg(button === 'dash' ? 'dash' : 'jump');
        how.append(press);
      } else {
        how.append(...cardKeys(next, keys).map(keyCap));
      }
      const bar = hold ? [Object.assign(document.createElement('div'), { className: 'power-hold' })] : [];
      plate.replaceChildren(...(touch ? [] : [mark]), how, ...bar);
      card.hidden = false;
    },
    hide() {
      power = null;
      shownAt = Infinity;
      pressed = false;
      card.hidden = true;
    },
    follow({ x, y, width, height }) {
      card.style.cssText = `--lx:${x}px;--ly:${y}px;--lw:${width}px;--lh:${height}px`;
      card.classList.toggle('low', y < root.clientHeight / 2);
    },
    setPressed(down) {
      card.classList.toggle('down', down);
    },
  };
}
