// Paints the title screen's pictures from the fungi atlases: `node scripts/art/title-scene.mjs`.
// cave.webp is the cave, centred on the column and as tall as the window. The trunks stand either side of it.
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';

const art = (name) => new URL(`../../src/art/${name}`, import.meta.url);
const atlas = (name) => `data:image/webp;base64,${readFileSync(art(`fungi/${name}.webp`)).toString('base64')}`;

async function paint({ heroesUrl, stipeUrl, cardsUrl }) {
  const picture = async (url) => {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  };
  const canvasOf = (w, h) => {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(w);
    canvas.height = Math.round(h);
    return [canvas, canvas.getContext('2d', { willReadFrequently: true })];
  };
  const seeded = (seed) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const rgba = ([r, g, b], a = 1) => `rgb(${r} ${g} ${b} / ${a})`;
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

  /** A cell of an atlas (red haze light, green glow, blue coverage) as a lit body, and the light its gills throw. */
  function tint(source, { body, haze, rim, glow, glowAmount }) {
    const { width: w, height: h } = source.canvas;
    const texels = source.getImageData(0, 0, w, h).data;
    const [bodyCanvas, bodyCtx] = canvasOf(w, h);
    const [lightCanvas, lightCtx] = canvasOf(w, h);
    const lit = bodyCtx.createImageData(w, h);
    const cone = lightCtx.createImageData(w, h);
    for (let i = 0; i < texels.length; i += 4) {
      const r = (texels[i] / 255) ** 2 * rim;
      const g = (texels[i + 1] / 255) ** 2 * glowAmount;
      const b = texels[i + 2] / 255;
      const x = ((i / 4) % w) / w;
      const side = Math.min(1, Math.min(x, 1 - x) / 0.16);
      const y = Math.floor(i / 4 / w) / h;
      for (let k = 0; k < 3; k++) {
        lit.data[i + k] = Math.min(255, body[k] + haze[k] * r + glow[k] * g);
        cone.data[i + k] = glow[k];
      }
      lit.data[i + 3] = b * 255;
      cone.data[i + 3] = g * (1 - b) * side * side * Math.min(1, (1 - y) / 0.25) * 255;
    }
    bodyCtx.putImageData(lit, 0, 0);
    lightCtx.putImageData(cone, 0, 0);
    return [bodyCanvas, lightCanvas];
  }

  const W = 3072;
  const H = 1280;
  const [canvas, ctx] = canvasOf(W, H);
  ctx.imageSmoothingQuality = 'high';
  const X = (x) => W / 2 + x * H;
  const Y = (y) => y * H;

  const INDIGO = [16, 18, 52];
  const NIGHT = [5, 9, 22];
  const HAZE = [34, 118, 116];
  const GLOW = [58, 196, 178];

  const sky = ctx.createLinearGradient(0, 0, 0, H);
  for (const [at, color] of [[0, [7, 9, 30]], [0.35, [10, 22, 46]], [0.7, [9, 32, 46]], [1, [5, 16, 26]]]) sky.addColorStop(at, rgba(color));
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  function well(x, y, rx, ry, color, alpha, op = 'screen') {
    ctx.save();
    ctx.globalCompositeOperation = op;
    ctx.translate(X(x), Y(y));
    ctx.scale(rx * H, ry * H);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    for (let s = 0; s <= 8; s++) g.addColorStop(s / 8, rgba(color, alpha * (Math.cos((Math.PI * s) / 8) * 0.5 + 0.5)));
    ctx.fillStyle = g;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }

  const heroes = await picture(heroesUrl);
  const CELL = 512;
  const CELL_H = 768;
  const NAMES = ['parasol', 'bolete', 'cluster', 'funnel', 'bracket', 'buttons', 'aged', 'inkcap', 'bonnets', 'leaner'];

  /** `x` is the card's centre, `base` its foot and `height` the card's, all in window heights. */
  function hero({ name, x, base, height, flip = false, turn = 0, body, haze = HAZE, rim, glow = GLOW, glowAmount, cone = 0.5, blur = 0, alpha = 1 }) {
    const card = NAMES.indexOf(name);
    const [, cell] = canvasOf(CELL, CELL_H);
    cell.drawImage(heroes, (card % 5) * CELL, Math.floor(card / 5) * CELL_H, CELL, CELL_H, 0, 0, CELL, CELL_H);
    const [lit, light] = tint(cell, { body, haze, rim, glow, glowAmount });
    const [h, w] = [height * H, (height * H * CELL) / CELL_H];
    ctx.save();
    ctx.translate(X(x), Y(base));
    ctx.rotate(turn);
    if (flip) ctx.scale(-1, 1);
    ctx.globalAlpha = alpha;
    ctx.filter = blur ? `blur(${blur}px)` : 'none';
    ctx.drawImage(lit, -w / 2, -h, w, h);
    ctx.filter = 'blur(6px)';
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = alpha * cone;
    ctx.drawImage(light, -w / 2, -h, w, h);
    ctx.restore();
  }

  function shaft(x, spread, slant, alpha) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.filter = 'blur(26px)';
    const g = ctx.createLinearGradient(0, 0, 0, Y(0.85));
    g.addColorStop(0, rgba([70, 120, 160], alpha));
    g.addColorStop(1, rgba([40, 130, 130], 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(X(x - spread / 2), -40);
    ctx.lineTo(X(x + spread / 2), -40);
    ctx.lineTo(X(x + slant + spread), Y(0.9));
    ctx.lineTo(X(x + slant - spread), Y(0.9));
    ctx.fill();
    ctx.restore();
  }

  /** Dark ground or roof: a wandering edge, a fringe of moss along it, and solid dark past it. */
  function mass({ seed, edge, color, blur, fringe, roof = false }) {
    const random = seeded(seed);
    const waves = [3, 7, 17, 41].map((f) => [f, random() * 6.3, 0.02 / Math.sqrt(f / 3)]);
    const y = (x) => edge(x) + waves.reduce((sum, [f, p, a]) => sum + Math.sin(x * f + p) * a, 0);
    ctx.save();
    ctx.filter = blur ? `blur(${blur}px)` : 'none';
    ctx.fillStyle = rgba(color);
    ctx.beginPath();
    ctx.moveTo(-60, roof ? -60 : H + 60);
    for (let x = -1.3; x <= 1.3; x += 0.004) ctx.lineTo(X(x), Y(y(x)));
    ctx.lineTo(W + 60, roof ? -60 : H + 60);
    ctx.fill();
    ctx.strokeStyle = rgba(color);
    for (let i = 0; i < fringe; i++) {
      const x = -1.25 + random() * 2.5;
      const reach = (roof ? 0.02 + 0.16 * random() ** 3 : -(0.006 + 0.016 * random())) * H;
      ctx.lineWidth = roof ? 1.5 + random() * 4 : 1.5;
      ctx.beginPath();
      ctx.moveTo(X(x), Y(y(x)) - Math.sign(reach) * 6);
      ctx.quadraticCurveTo(X(x) + (random() - 0.5) * 22, Y(y(x)) + reach / 2, X(x) + (random() - 0.5) * 30, Y(y(x)) + reach);
      ctx.stroke();
    }
    ctx.restore();
  }

  well(0, -0.05, 1.3, 0.75, [52, 52, 150], 0.34);
  well(-0.62, 0.5, 0.75, 0.62, HAZE, 0.5);
  well(0.66, 0.56, 0.75, 0.6, HAZE, 0.46);
  well(0, 0.66, 0.5, 0.55, HAZE, 0.26);
  for (const [x, spread, slant, alpha] of [[-0.72, 0.1, 0.16, 0.2], [-0.4, 0.05, 0.12, 0.14], [0.36, 0.07, -0.12, 0.14], [0.86, 0.12, -0.18, 0.2]]) shaft(x, spread, slant, alpha);

  const far = { rim: 0.12, glowAmount: 0.16, cone: 0.25, blur: 5 };
  const FAR = [[16, 58, 74], [18, 66, 80]];
  for (const [name, x, base, height, flip, alpha] of [
    ['parasol', -1.08, 1.02, 0.78, false, 0.7], ['inkcap', -0.86, 1.04, 0.95, false, 0.5], ['bonnets', -0.42, 1.0, 0.82, true, 0.62],
    ['parasol', -0.17, 1.02, 0.55, false, 0.38], ['buttons', 0.09, 1.03, 0.5, false, 0.36], ['cluster', 0.26, 1.02, 0.66, true, 0.42],
    ['parasol', 0.47, 1.04, 0.98, false, 0.5], ['bonnets', 0.8, 1.0, 0.72, false, 0.6], ['aged', 1.06, 1.03, 0.9, true, 0.6],
  ]) hero({ name, x, base, height, flip, alpha, body: FAR[name.length % 2], ...far });

  well(0, 1.02, 1.5, 0.3, HAZE, 0.3);
  well(-0.6, 0.62, 0.5, 0.36, HAZE, 0.22);
  well(0.62, 0.66, 0.5, 0.36, HAZE, 0.2);

  const mid = { body: [8, 27, 40], rim: 0.5, glowAmount: 0.55, cone: 0.7, blur: 1.2 };
  for (const [name, x, base, height, flip, turn] of [
    ['parasol', -0.65, 1.06, 0.92, false, 0.03], ['leaner', 0.7, 1.05, 0.88, true, 0], ['bolete', -1.06, 1.06, 0.72, false, -0.04], ['cluster', 1.05, 1.08, 0.86, false, 0.03],
  ]) hero({ name, x, base, height, flip, turn, ...mid });

  well(0, 1.06, 1.5, 0.26, HAZE, 0.26);
  mass({ seed: 11, edge: (x) => 0.965 - 0.05 * Math.min(1, (x / 0.8) ** 2), color: [7, 24, 33], blur: 2, fringe: 900 });

  const near = { body: [4, 12, 20], rim: 0.28, glowAmount: 0.3, cone: 0.45, blur: 0.6 };
  for (const [name, x, base, height, flip, turn] of [
    ['buttons', -0.5, 1.0, 0.34, false, 0], ['inkcap', 0.5, 1.0, 0.36, true, 0.02], ['bonnets', -0.84, 1.02, 0.42, false, 0], ['buttons', 0.86, 1.04, 0.5, true, 0],
  ]) hero({ name, x, base, height, flip, turn, ...near });
  mass({ seed: 23, edge: (x) => 0.99 - 0.06 * Math.min(1.4, (x / 0.75) ** 2), color: [3, 8, 15], blur: 0, fringe: 1600 });
  mass({ seed: 5, edge: (x) => -0.06 + 0.13 * Math.min(1.5, (x / 0.75) ** 2), color: [3, 6, 15], blur: 3, fringe: 130, roof: true });

  // The middle stays quiet and the far edges dark, so the logo and the shelves are what the eye finds.
  well(0, 0.5, 0.42, 0.75, NIGHT, 0.36, 'source-over');
  for (const side of [-1, 1]) well(side * 1.25, 0.5, 0.62, 1.1, NIGHT, 0.75, 'source-over');

  const random = seeded(99);
  const pixels = ctx.getImageData(0, 0, W, H);
  for (let i = 0; i < pixels.data.length; i += 4) {
    const grain = (random() + random() - 1) * 2.2;
    for (let k = 0; k < 3; k++) pixels.data[i + k] += grain;
  }
  ctx.putImageData(pixels, 0, 0);

  const stipe = await picture(stipeUrl);
  const cards = await picture(cardsUrl);
  const TRUNK_W = 480;
  const TRUNK_H = 1280;
  const ease = (from, to, v) => {
    const t = Math.min(1, Math.max(0, (v - from) / (to - from)));
    return t * t * (3 - 2 * t);
  };
  /** A left trunk, its inner edge to the right, flaring into roots at its foot and into the roof at its head. */
  function trunk({ variant, phase, brackets }) {
    const inner = (t) => 340 + 13 * Math.sin(t * 6.1 + phase) + 5 * Math.sin(t * 15 + phase * 3) + 130 * ease(0.8, 1.02, t) ** 2;
    const outer = (t) => 105 + 16 * Math.sin(t * 5.2 + phase * 2) + 6 * Math.sin(t * 13 + phase) - 130 * ease(0.76, 1.02, t) ** 2 - 70 * ease(0.2, -0.02, t);
    const [, shape] = canvasOf(TRUNK_W, TRUNK_H);
    // The atlases are black where nothing grows.
    shape.globalCompositeOperation = 'lighten';
    const cell = cards.width / 4;
    for (const { card, t, size } of brackets) {
      const [growth, fade] = canvasOf(cell, cell);
      fade.drawImage(cards, (card % 4) * cell, Math.floor(card / 4) * cell, cell, cell, 0, 0, cell, cell);
      const root = fade.createLinearGradient(0, 0, cell * 0.3, 0);
      root.addColorStop(0, 'black');
      root.addColorStop(1, 'transparent');
      fade.fillStyle = root;
      fade.fillRect(0, 0, cell, cell);
      shape.save();
      shape.translate(outer(t) + 30, t * TRUNK_H);
      shape.scale(-1, 1);
      shape.drawImage(growth, -size * 0.04, -size / 2, size, size);
      shape.restore();
    }
    const half = stipe.width / 2;
    for (let y = 0; y < TRUNK_H; y++) {
      const t = y / TRUNK_H;
      // The bark fills the middle three quarters of its cell, and its hairs the rest.
      const span = (inner(t) - outer(t)) / 0.75;
      shape.drawImage(stipe, variant * half, (y / TRUNK_H) * stipe.height, half, 2, outer(t) - span * 0.125, y, span, 1);
    }
    const [lit] = tint(shape, { body: [4, 11, 21], haze: [44, 128, 132], rim: 0.5, glow: GLOW, glowAmount: 0.4 });
    return lit.toDataURL('image/webp', 0.75);
  }

  return {
    cave: canvas.toDataURL('image/webp', 0.88),
    'trunk-left': trunk({ variant: 0, phase: 0.4, brackets: [{ card: 4, t: 0.6, size: 190 }, { card: 9, t: 0.27, size: 130 }] }),
    'trunk-right': trunk({ variant: 1, phase: 2.6, brackets: [{ card: 6, t: 0.5, size: 180 }, { card: 8, t: 0.22, size: 120 }] }),
  };
}

const browser = await chromium.launch();
const page = await browser.newPage();
const pictures = await page.evaluate(paint, { heroesUrl: atlas('heroes'), stipeUrl: atlas('stalk-stipe'), cardsUrl: atlas('stalk-cards') });
await browser.close();
for (const [name, url] of Object.entries(pictures)) {
  const bytes = Buffer.from(url.split(',')[1], 'base64');
  writeFileSync(art(`title/${name}.webp`), bytes);
  console.log(`${name}.webp: ${bytes.length} bytes`);
}
