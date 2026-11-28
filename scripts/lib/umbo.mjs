const COLUMN_WIDTH = 18;

export function bodyScreenRectPx(pos, body, viewport, screen) {
  const contentHeight = screen.height - viewport.letterbox.top - viewport.letterbox.bottom;
  const pixelsPerTile = contentHeight / viewport.visibleHeight;
  const leftEdge = COLUMN_WIDTH / 2 - viewport.visibleWidth / 2;
  const toX = (x) => (x - leftEdge) * pixelsPerTile;
  const toY = (y, cameraY) =>
    viewport.letterbox.top + (cameraY + viewport.visibleHeight / 2 - y) * pixelsPerTile;
  return {
    pixelsPerTile,
    at: (cameraY) => ({
      left: toX(pos.x - body.halfWidth),
      right: toX(pos.x + body.halfWidth),
      top: toY(pos.y + body.height, cameraY),
      bottom: toY(pos.y, cameraY),
    }),
  };
}

const MATCHERS = {
  collisionBox: ([r, g, b]) => r > 200 && g < 90 && b > 200,
  umboBody: ([r, g, b]) => r > 225 && g > 235 && b > 245,
};

/** Bounding box, in image pixels, of the pixels a matcher accepts. */
export function pixelBox(page, png, matcher) {
  return page.evaluate(
    async ({ b64, source }) => {
      const matches = new Function(`return ${source}`)();
      const image = new Image();
      image.src = `data:image/png;base64,${b64}`;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(image, 0, 0);
      const { data } = ctx.getImageData(0, 0, image.width, image.height);
      const box = { left: image.width, right: 0, top: image.height, bottom: 0 };
      let pixels = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (!matches([data[i], data[i + 1], data[i + 2]])) continue;
        const x = (i / 4) % image.width;
        const y = Math.floor(i / 4 / image.width);
        box.left = Math.min(box.left, x);
        box.right = Math.max(box.right, x + 1);
        box.top = Math.min(box.top, y);
        box.bottom = Math.max(box.bottom, y + 1);
        pixels++;
      }
      return { pixels, box: pixels > 0 ? box : null, screen: { width: image.width, height: image.height } };
    },
    { b64: png.toString('base64'), source: MATCHERS[matcher].toString() },
  );
}

/** Ticks the debug panel's collision box, opening the panel first. */
export async function showCollisionBox(page) {
  const root = page.locator('.lil-gui.lil-root');
  if (!(await root.isVisible())) await page.keyboard.press('Backquote');
  if (await root.evaluate((element) => element.classList.contains('lil-closed'))) {
    await root.locator('.lil-title').first().click();
  }
  await page
    .locator('.lil-gui .lil-controller', { has: page.locator('.lil-name', { hasText: /^collision box$/ }) })
    .locator('input')
    .check();
  await page.waitForTimeout(100);
}
