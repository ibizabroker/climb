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

/** The last giant, open and crowned, on a stem in the colours of the three biomes. */
const CROWN_GLYPH =
  '<svg class="card-glyph" viewBox="0 0 64 64" aria-hidden="true" stroke-linecap="round" stroke-linejoin="round">' +
  '<g fill="none" stroke-width="5"><path d="M32 60v-9" stroke="#2ee6ea"/><path d="M32 50v-8" stroke="#ffb46a"/><path d="M32 41v-7" stroke="#b08cff"/></g>' +
  '<path d="M6 33C8 23 19 17 32 17s24 6 26 16c-7 3-16 4-26 4S13 36 6 33z" fill="#fff0d6"/>' +
  '<path d="M6 33c7 3 16 4 26 4s19-1 26-4M20 36.2l5-5M32 37v-6M44 36.2l-5-5" fill="none" stroke="#c9a08c" stroke-width="1.4"/>' +
  '<path d="M24 16l-2.5-9 5.5 4.5L32 4l4 7.5L41.5 7 39 16c-4 1.6-11 1.6-15 0z" fill="#fff0d6" stroke="#52ffc6" stroke-width="1.6"/></svg>';

const BEST_GLYPH =
  '<svg class="card-best" viewBox="0 0 12 12" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11V1.5"/><path d="M3 2h6.5L7.5 4.5 9.5 7H3z" fill="currentColor" stroke-width="1"/></svg>';

export interface EndCard {
  /** The time it shows: the whole climb's steps, or this world's alone when the climb did not time every biome. */
  readonly steps: number;
  /** Each biome's share of a whole climb, bottom to top. Empty when there is none to show. */
  readonly biomes: readonly { readonly name: string; readonly steps: number }[];
  /** Whether each seed of the world was taken, in the world's order. */
  readonly seeds: readonly boolean[];
  /** The time is the fastest kept for this mode. */
  readonly best: boolean;
  /** The climb ended at the crown, so the card shows the open giant over the last picture of the crown's film, on a shade that keeps its text clear. */
  readonly crowned: boolean;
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
  const hideEnd = (): void => {
    end.hidden = true;
    shownAt = Infinity;
    pressed = false;
  };
  /** The card hides as it closes, so a screen opened after it does not show it through its backdrop. */
  const dismiss = (): void => {
    hideEnd();
    onDismiss();
  };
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
    dismiss();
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
    dismiss();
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
    showEndCard({ steps, biomes, seeds, best, crowned }) {
      end.classList.toggle('crowned', crowned);
      const dots = seedDotsHtml(seeds);
      const shares = biomes.map(({ name, steps: share }) => `<div><span>${name}</span><span>${timerText(share)}</span></div>`).join('');
      end.innerHTML =
        `<div class="card-end-body">${crowned ? CROWN_GLYPH : BIOME_GLYPH}<div class="card-time">${best ? BEST_GLYPH : ''}<span>${timerText(steps)}</span></div>` +
        (shares ? `<div class="card-biomes">${shares}</div>` : '') +
        (dots ? `<div class="card-dots">${dots}</div>` : '') +
        '</div>';
      shownAt = now();
      end.hidden = false;
      title.hidden = true;
    },
    hideEndCard: hideEnd,
  };
}
