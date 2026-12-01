import './cards.css';
import { timerText } from '../render/hud';

/** Biome 1's glow colour, the teal of its gills (the first entry of the bands' `glow`). */
const BIOME_GLOW = '#2ee6ea';
/** How long the title card shows over a running climb, in milliseconds. It matches `card-title` in cards.css. */
export const TITLE_CARD_MS = 2500;
/** An input this soon after the end card shows is not meant for it. */
export const END_CARD_LOCK_MS = 2000;
/** A tap's click arrives within this long of its lift; one that never comes stops being swallowed after it. */
const CLICK_GRACE_MS = 500;
const MODIFIER_KEYS: ReadonlySet<string> = new Set(['Meta', 'Alt', 'Control', 'Shift']);

/** Three shelf fungi stacked up a stalk, each narrower than the one below, with a spore rising off the top. */
const BIOME_GLYPH =
  `<svg class="card-glyph" viewBox="0 0 48 48" aria-hidden="true" fill="none" stroke="${BIOME_GLOW}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">` +
  '<path d="M24 44V14"/>' +
  `<path d="M8 41c0-6 7-9 16-9s16 3 16 9z" fill="${BIOME_GLOW}" fill-opacity="0.25"/>` +
  `<path d="M13 30c0-5 5-7.5 11-7.5S35 25 35 30z" fill="${BIOME_GLOW}" fill-opacity="0.25"/>` +
  `<path d="M17.5 20c0-4 3-6 6.5-6s6.5 2 6.5 6z" fill="${BIOME_GLOW}" fill-opacity="0.25"/>` +
  `<circle cx="24" cy="6" r="2" fill="${BIOME_GLOW}" stroke="none"/></svg>`;

const BEST_GLYPH =
  '<svg class="card-best" viewBox="0 0 12 12" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11V1.5"/><path d="M3 2h6.5L7.5 4.5 9.5 7H3z" fill="currentColor" stroke-width="1"/></svg>';

export interface EndCard {
  /** The run's steps from its first step to the shrine. */
  readonly steps: number;
  /** Whether each seed of the world was taken, in the world's order. */
  readonly seeds: readonly boolean[];
  /** The time is the fastest finish kept for this world and mode. */
  readonly best: boolean;
}

/** One dot per seed in the world, filled when taken. */
export const seedDotsHtml = (seeds: readonly boolean[]): string =>
  seeds.map((taken) => `<i class="card-dot${taken ? ' taken' : ''}"></i>`).join('');

export interface Cards {
  /** Fades the biome's glyph in and out over the running climb. It never pauses anything. */
  readonly showTitleCard: () => void;
  readonly hideTitleCard: () => void;
  readonly showEndCard: (card: EndCard) => void;
  readonly hideEndCard: () => void;
}

/** `onDismiss` runs on the first key press or tap lift `END_CARD_LOCK_MS` after the end card shows. */
export function createCards(root: HTMLElement, onDismiss: () => void, now: () => number = () => performance.now()): Cards {
  const title = document.createElement('div');
  title.className = 'card card-title';
  title.hidden = true;
  title.innerHTML = BIOME_GLYPH;
  title.addEventListener('animationend', () => {
    title.hidden = true;
  });
  const end = document.createElement('div');
  end.className = 'card card-end';
  end.hidden = true;
  root.append(title, end);

  let shownAt = Infinity;
  /** A press that began on the end card and has not lifted yet. */
  let pressed = false;
  const open = (): boolean => !end.hidden && now() - shownAt >= END_CARD_LOCK_MS;
  /** The input that leaves the end card is spent on it, so the title it opens does not also hear it. */
  const spend = (event: Event): void => {
    event.stopImmediatePropagation();
    event.preventDefault();
  };
  const onKey = (event: KeyboardEvent): void => {
    if (!open()) return;
    // A held key or a bare modifier is not a request to leave.
    if (event.repeat || MODIFIER_KEYS.has(event.key)) return spend(event);
    spend(event);
    onDismiss();
  };
  const onDown = (event: Event): void => {
    if (!open()) return;
    pressed = true;
    spend(event);
  };
  /** The lift closes the card; the click that follows it belongs to the card too, not to the title under the finger. */
  const onUp = (event: Event): void => {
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
  };
  window.addEventListener('keydown', onKey, { capture: true });
  window.addEventListener('pointerdown', onDown, { capture: true });
  window.addEventListener('pointerup', onUp, { capture: true });
  window.addEventListener('pointercancel', () => (pressed = false), { capture: true });

  return {
    showTitleCard() {
      title.hidden = true;
      void title.offsetWidth;
      title.hidden = false;
    },
    hideTitleCard() {
      title.hidden = true;
    },
    showEndCard({ steps, seeds, best }) {
      const dots = seedDotsHtml(seeds);
      end.innerHTML =
        `${BIOME_GLYPH}<div class="card-time">${best ? BEST_GLYPH : ''}<span>${timerText(steps)}</span></div>` +
        (dots ? `<div class="card-dots">${dots}</div>` : '');
      shownAt = now();
      end.hidden = false;
      title.hidden = true;
    },
    hideEndCard() {
      end.hidden = true;
      shownAt = Infinity;
    },
  };
}
