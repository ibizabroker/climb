import './ability-card.css';
import { buttonFor, keyCapText, PAUSE_ALWAYS, type Bindings, type KeyCode } from '../input/bindings';
import type { Button } from '../input/intents';
import type { Power } from '../level/entities';
import { DEMO_STAGES } from '../render/power-demo';
import type { Inset } from '../render/stage';
import type { RunEvent } from '../sim/events';
import { iconSvg, type IconName } from './icons';

/** A press this soon after the card shows is the one that was already in the player's hand, not an answer to the card. */
export const CARD_LOCK_MS = 400;
/** A tap's click arrives within this long of its lift; one that never comes stops being swallowed after it. */
const CLICK_GRACE_MS = 500;

interface PowerCard {
  /** The button the power is used with, and so the keys the card shows and the key that closes it. */
  readonly button: Button;
  readonly icon: IconName;
  /** A glide lasts as long as jump is held, so the card shows a hold and not a tap. */
  readonly hold: boolean;
  /** The sentence, split around the keys when it shows them: what to do, then what that does. */
  readonly say: { readonly lead: string; readonly tail: string };
  /** Whether the sentence carries the keys (or the on-screen button) inline. Jump has too many keys to list, and its name is in the sentence. */
  readonly keys: boolean;
}

export const POWER_CARDS: Readonly<Record<Power, PowerCard>> = {
  dash: { button: 'dash', icon: 'dash', hold: false, say: { lead: 'Press', tail: 'to dash' }, keys: true },
  glide: { button: 'jump', icon: 'glide', hold: true, say: { lead: 'Hold jump in the air to glide', tail: '' }, keys: false },
};

/** The caps the card draws for `power`, from the keys as the player has them now. A power whose card shows no keys has none. */
export const cardKeys = (power: Power, bindings: Bindings): readonly KeyCode[] => (POWER_CARDS[power].keys ? bindings[POWER_CARDS[power].button] : []);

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

export interface AbilityCard {
  /** Opens the card for `power`, with the caps of the player's own keys as they are now, or the on-screen button on a touch screen. */
  readonly show: (power: Power, touch: boolean) => void;
  readonly hide: () => void;
  /** The card's window, in CSS pixels from the root's top-left, where the demo's stage draws. */
  readonly window: () => Inset;
  /** Whether the demo's key or button is down on this frame. */
  readonly setPressed: (down: boolean) => void;
}

const SPORES = 7;
function word(className: string, text: string): HTMLElement {
  const el = document.createElement('span');
  el.className = className;
  el.textContent = text;
  return el;
}

function keyCap(code: KeyCode): HTMLElement {
  const cap = document.createElement('span');
  cap.className = 'menu-keycap';
  cap.dataset.code = code;
  cap.textContent = keyCapText(code);
  return cap;
}

/**
 * The card is a shrine of its own: the world dims, and under a cap with mint gills a window opens onto a little stage
 * where Umbo's own rig plays the move. Under it sits a plate in the shrine's stalk colours with the move in a sentence, the keys inline. `onDismiss` runs on the power's key, on Escape,
 * or on a tap that begins and ends on the card, `CARD_LOCK_MS` after it shows. The key is spent on the card so the climb never hears it.
 */
export function createAbilityCard(root: HTMLElement, bindings: () => Bindings, onDismiss: () => void, now: () => number = () => performance.now()): AbilityCard {
  const card = document.createElement('div');
  card.className = 'power-card';
  card.hidden = true;
  const frame = document.createElement('div');
  frame.className = 'power-frame';
  const cap = document.createElement('div');
  cap.className = 'power-cap';
  cap.append(
    ...Array.from({ length: SPORES }, (_, i) => {
      const spore = document.createElement('i');
      spore.className = 'power-spore';
      spore.style.setProperty('--n', String(i));
      return spore;
    }),
  );
  const view = document.createElement('div');
  view.className = 'power-window';
  const plate = document.createElement('div');
  plate.className = 'power-plate';
  frame.append(cap, view, plate);
  card.append(frame);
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
    show(next, touch) {
      const { button, icon, hold, say, keys } = POWER_CARDS[next];
      power = next;
      shownAt = now();
      plate.className = `power-plate${hold ? ' hold' : ''}`;
      plate.setAttribute('aria-label', next);
      const mark = document.createElement('div');
      mark.className = 'power-mark';
      mark.innerHTML = iconSvg(icon);
      const how = document.createElement('div');
      how.className = 'power-how';
      if (keys && touch) {
        const press = document.createElement('div');
        press.className = 'power-button';
        press.innerHTML = iconSvg(button === 'dash' ? 'dash' : 'jump');
        how.append(press);
      } else if (keys) {
        const caps = cardKeys(next, bindings()).map(keyCap);
        how.append(...caps.flatMap((cap, i) => (i === 0 ? [cap] : [word('power-or', 'or'), cap])));
      }
      how.prepend(word('power-say', say.lead));
      if (say.tail) how.append(word('power-say', say.tail));
      const bar = hold ? [Object.assign(document.createElement('div'), { className: 'power-hold' })] : [];
      plate.replaceChildren(...(keys && touch ? [] : [mark]), how, ...bar);
      const { left, right, bottom, top } = DEMO_STAGES[next].view;
      card.style.setProperty('--aspect', String((right - left) / (top - bottom)));
      card.hidden = false;
    },
    hide() {
      power = null;
      shownAt = Infinity;
      pressed = false;
      card.hidden = true;
    },
    window() {
      const at = view.getBoundingClientRect();
      const from = root.getBoundingClientRect();
      return { left: at.left - from.left, top: at.top - from.top, width: at.width, height: at.height };
    },
    setPressed(down) {
      card.classList.toggle('down', down);
    },
  };
}
