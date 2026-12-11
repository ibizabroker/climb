// Draws Umbo standing in Biome 1 from the game's own parts, idle pose, palette and rim, and writes the still the menus
// show (src/ui/umbo-still.svg) and the app icons (public/favicon.svg, public/apple-touch-icon.png).
// Usage: node scripts/umbo-still.mjs, after scripts/sync-umbo.mjs or a change to Umbo's look.
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

const root = new URL('../', import.meta.url);
const vite = await createServer({ server: { middlewareMode: true, ws: false }, appType: 'custom', logLevel: 'error' });
const load = (path) => vite.ssrLoadModule(path);
const [{ UMBO }, { partTransforms }, { createRig }, { DEFAULT_TUNING }, { recolour, paletteNamed }, { LOOKS, HIDDEN }, { RIMMED }, { BIOME_1_BANDS }] = await Promise.all(
  ['/src/art/umbo/spec.ts', '/src/rig/transforms.ts', '/src/rig/rig.ts', '/src/sim/tuning.ts', '/src/render/umbo-atlas.ts', '/src/render/umbo-look.ts', '/src/render/umbo.ts', '/src/render/bands.ts'].map(load),
);

const look = LOOKS.cap;
const palette = paletteNamed(look.palette);
const IDLE = { facing: 1, forward: 0, rise: 0, motion: { kind: 'ground' }, events: [] };
const maps = partTransforms(createRig(1).step(IDLE, DEFAULT_TUNING));
/** The material's rim reaches 6 texels of the 2-per-unit atlas into a part, and half of a stroke lies outside it. */
const RIM_STROKE = 6;

/** What the material's rim adds to a colour at a part's edge. */
const rimmed = (svg) =>
  svg.replace(/#[0-9a-f]{6}\b/gi, (hex) => {
    const base = parseInt(hex.slice(1), 16);
    const lit = [16, 8, 0].map((shift) => Math.min(255, Math.round(((base >> shift) & 255) + ((BIOME_1_BANDS.colors.glow[0] >> shift) & 255) * look.rim)));
    return `#${lit.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
  });

function drawn(id) {
  const file = readFileSync(new URL(`src/art/umbo/parts/${id}.svg`, root), 'utf8');
  const inner = /<svg[^>]*>([\s\S]*)<\/svg>/.exec(file)[1].replace(/<!--.*?-->/g, '').replace(/>\s+</g, '><').trim();
  const svg = recolour(inner, palette).replace(/id="[^"]*"|url\(#[^)]*\)/g, (ref) => (ref.startsWith('id') ? `id="umbo-${id}"` : `url(#umbo-${id})`));
  if (!RIMMED.has(id)) return svg;
  // A tassel is thinner than its rim, and the soft light around its bead stays in the game.
  if (id.startsWith('tassel')) return rimmed(svg.replace(/<defs>.*<\/defs>/, '').replace(/<circle[^>]*url[^>]*>/, ''));
  const shape = svg.replace(/<defs>.*<\/defs>/, '');
  const rim = rimmed(svg).replaceAll(`umbo-${id}`, `umbo-${id}-rim`).replace(/ fill="([^"]+)"\/>/, ` fill="none" stroke="$1" stroke-width="${RIM_STROKE}"/>`);
  return `${svg}<clipPath id="umbo-${id}-edge">${shape.replace(/ fill="[^"]+"/, '')}</clipPath><g clip-path="url(#umbo-${id}-edge)">${rim}</g>`;
}

const matrix = (map) => map.map((n) => +n.toFixed(3)).join(' ');
const figure = UMBO.parts
  .filter(({ id }) => !HIDDEN.has(id) && maps[id].some((n) => n !== 0))
  .map(({ id }) => `<g transform="matrix(${matrix(maps[id])})">${drawn(id)}</g>`)
  .join('');
const icon = (size, corner) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${size}" height="${size}"><rect width="64" height="64" rx="${corner}" fill="#0d2733"/><g transform="translate(32 59.5) scale(.74)">${figure}</g></svg>`;

writeFileSync(new URL('src/ui/umbo-still.svg', root), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-40 -80 80 82">${figure}</svg>\n`);
writeFileSync(new URL('public/favicon.svg', root), `${icon(64, 14)}\n`);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 180, height: 180 } });
await page.setContent(`<style>body{margin:0}svg{display:block}</style>${icon(180, 0)}`);
await page.screenshot({ path: new URL('public/apple-touch-icon.png', root).pathname });
await browser.close();
await vite.close();
