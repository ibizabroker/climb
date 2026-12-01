import './cards.css';
import { timerText } from '../render/hud';

/** Biome 1's glow colour, the teal of its gills (the first entry of the bands' `glow`). */
const BIOME_GLOW = '#2ee6ea';
/** How long the title card shows over a running climb, in milliseconds. It matches `card-title` in cards.css. */
export const TITLE_CARD_MS = 2500;
/** An input this soon after the end card shows is not meant for it. */
export const END_CARD_LOCK_MS = 2000;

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
  readonly showEndCard: (card: EndCard) => void;
  readonly hideEndCard: () => void;
}

/** `onDismiss` runs on the first key, tap or click `END_CARD_LOCK_MS` after the end card shows. */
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
  /** The input that leaves the end card is spent on it, so the title it opens does not also hear it. */
  const onInput = (event: Event): void => {
    if (end.hidden || now() - shownAt < END_CARD_LOCK_MS) return;
    event.stopImmediatePropagation();
    event.preventDefault();
    onDismiss();
  };
  window.addEventListener('keydown', onInput, { capture: true });
  window.addEventListener('pointerdown', onInput, { capture: true });

  return {
    showTitleCard() {
      title.hidden = true;
      void title.offsetWidth;
      title.hidden = false;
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
