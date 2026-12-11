import type { ClimbView } from './menu-model';

export function umboDefs(capId: string): string {
  return `<defs><linearGradient id="${capId}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5b55c6"/><stop offset="1" stop-color="#37328c"/></linearGradient></defs>`;
}

export function umboBody(capId: string): string {
  return (
    '<ellipse cx="24" cy="57" rx="5" ry="3.2" fill="#cdc4dc"/><ellipse cx="36" cy="57" rx="5" ry="3.2" fill="#cdc4dc"/>' +
    '<rect x="17" y="27" width="26" height="29" rx="10" fill="#ebe5f2"/>' +
    '<ellipse cx="25" cy="40" rx="3.3" ry="4.4" fill="#191430"/><ellipse cx="35" cy="40" rx="3.3" ry="4.4" fill="#191430"/>' +
    '<circle cx="26" cy="38.5" r="1" fill="#fff"/><circle cx="36" cy="38.5" r="1" fill="#fff"/>' +
    `<path d="M3 30Q3 5 30 4q27 1 27 26-27 7-54 0Z" fill="url(#${capId})"/>` +
    '<circle cx="17" cy="18" r="4" fill="#4fcdb9"/><circle cx="32" cy="11" r="3.2" fill="#4fcdb9"/><circle cx="44" cy="21" r="4.4" fill="#4fcdb9"/><circle cx="27" cy="25" r="2.3" fill="#4fcdb9"/>'
  );
}

export const UMBO_SVG =
  '<svg viewBox="0 0 60 64" aria-hidden="true">' +
  umboDefs('menu-umbo-cap') +
  '<ellipse cx="30" cy="61" rx="15" ry="2.5" fill="#06201d" opacity=".7"/>' +
  `<g class="menu-umbo-body">${umboBody('menu-umbo-cap')}</g></svg>`;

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
    `<g transform="translate(${VINE_X + 18} ${Number(cy) - 14})"><path d="M0 14q0-13 13-14 13 1 13 14-13 3-26 0Z" fill="#4a45b4"/>` +
    '<rect x="6" y="13" width="14" height="10" rx="4" fill="#ebe5f2"/></g>' +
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
