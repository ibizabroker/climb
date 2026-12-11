import type { ClimbView } from './menu-model';
import still from './umbo-still.svg?raw';

/** Umbo as Biome 1 draws him, feet at 0 0 and 78 units tall. `ids` keeps his gradients apart from another drawing's on the page. */
export const umboStill = (ids: string): string => still.replace(/<\/?svg[^>]*>/g, '').replaceAll('umbo-', `${ids}-`);

export const UMBO_SVG =
  '<svg viewBox="0 0 60 64" aria-hidden="true">' +
  '<ellipse cx="30" cy="61" rx="15" ry="2.5" fill="#06201d" opacity=".7"/>' +
  `<g class="menu-umbo-body"><g transform="translate(30 60) scale(.75)">${umboStill('menu-umbo')}</g></g></svg>`;

const VINE_WIDTH = 270;
const VINE_HEIGHT = 440;
const VINE_X = 112;
const PAD = 30;

export function vineSvg(view: ClimbView): string {
  const y = (at: number) => (VINE_HEIGHT - PAD - at * (VINE_HEIGHT - 2 * PAD)).toFixed(1);
  const nodes = view.lanterns
    .map((l) => {
      const cy = y(l.at);
      const ring = l.checkpoint ? `<circle cx="${VINE_X}" cy="${cy}" r="13" fill="#52ffc6" opacity=".25"/>` : '';
      const label = l.checkpoint ? `<text x="${VINE_X - 20}" y="${Number(cy) + 4}" text-anchor="end" class="menu-vine-label">last lantern</text>` : '';
      const dot = l.passed
        ? `<circle cx="${VINE_X}" cy="${cy}" r="6" fill="#52ffc6"/>`
        : `<circle cx="${VINE_X}" cy="${cy}" r="6" fill="none" stroke="#3d6e69" stroke-width="2"/>`;
      return ring + dot + label;
    })
    .join('');
  const cy = y(view.umbo);
  const marker =
    `<g transform="translate(${VINE_X + 31} ${Number(cy) + 14}) scale(.37)">${umboStill('menu-vine')}</g>` +
    `<text x="${VINE_X + 52}" y="${Number(cy) + 5}" class="menu-vine-here">Umbo is here</text>`;
  return (
    `<svg viewBox="0 0 ${VINE_WIDTH} ${VINE_HEIGHT}" width="${VINE_WIDTH}" aria-hidden="true">` +
    `<path d="M${VINE_X} 6c3 50-3 100 0 150s3 100 0 150-3 90 0 130" stroke="#2b6f67" stroke-width="3" fill="none"/>` +
    nodes +
    marker +
    `<text x="${VINE_X + 18}" y="14" class="menu-vine-label">the top</text>` +
    '</svg>'
  );
}

const BONE = '#efe6cf';
const INK = '#140c1a';

/** A deadly mushroom: a spotted cap for the skull's top, hollow eyes, a stem for the jaw with its teeth, and crossed stalks behind. */
export const DEATH_CAP_SVG =
  '<svg viewBox="0 0 96 84" aria-hidden="true"><defs><linearGradient id="menu-death-cap" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e2493b"/><stop offset="1" stop-color="#9a2434"/></linearGradient></defs>' +
  `<g stroke="${INK}" stroke-width="3" stroke-linejoin="round" paint-order="stroke">` +
  `<g stroke-linecap="round"><path d="M11 53 85 79M85 53 11 79" stroke="${INK}" stroke-width="11" fill="none"/><path d="M11 53 85 79M85 53 11 79" stroke="${BONE}" stroke-width="6" fill="none"/></g>` +
  `<g fill="${BONE}" stroke="none"><circle cx="11" cy="53" r="5"/><circle cx="85" cy="53" r="5"/><circle cx="11" cy="79" r="5"/><circle cx="85" cy="79" r="5"/></g>` +
  `<rect x="27" y="45" width="42" height="21" rx="8" fill="${BONE}"/>` +
  '<path d="M7 41Q7 4 48 3Q89 4 89 41Q89 48 82 48H14Q7 48 7 41Z" fill="url(#menu-death-cap)"/></g>' +
  `<g fill="${BONE}"><circle cx="24" cy="19" r="5.5"/><circle cx="46" cy="12" r="5"/><circle cx="68" cy="18" r="6.5"/><circle cx="82" cy="31" r="3.5"/><circle cx="12" cy="31" r="3.5"/><circle cx="57" cy="24" r="2.5"/></g>` +
  `<g fill="${INK}"><ellipse cx="34" cy="34" rx="9" ry="8"/><ellipse cx="62" cy="34" rx="9" ry="8"/><path d="M48 35.5 44 43h8Z"/></g>` +
  `<g stroke="${INK}" stroke-width="2" stroke-linecap="round"><path d="M35 54v10M42.5 54v10M50 54v10M57.5 54v10" fill="none"/></g>` +
  '</svg>';
