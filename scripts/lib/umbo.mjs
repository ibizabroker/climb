const COLUMN_WIDTH = 18;

export function bodyScreenRectPx(pos, body, viewport, screen) {
  const contentHeight = screen.height - viewport.letterbox.top - viewport.letterbox.bottom;
  const pixelsPerTile = contentHeight / viewport.visibleHeight;
  const leftEdge = COLUMN_WIDTH / 2 - viewport.visibleWidth / 2;
  const toX = (x) => (x - leftEdge) * pixelsPerTile;
  const toY = (y) => viewport.letterbox.top + (viewport.visibleHeight - y) * pixelsPerTile;
  return {
    left: toX(pos.x - body.halfWidth),
    right: toX(pos.x + body.halfWidth),
    top: toY(pos.y + body.height),
    bottom: toY(pos.y),
  };
}

/** Bounding box, in image pixels, of the near-white pixels in a screenshot. */
export function whiteBox(page, png) {
  return page.evaluate(async (b64) => {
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
      if (data[i] <= 240 || data[i + 1] <= 240 || data[i + 2] <= 240) continue;
      const x = (i / 4) % image.width;
      const y = Math.floor(i / 4 / image.width);
      box.left = Math.min(box.left, x);
      box.right = Math.max(box.right, x + 1);
      box.top = Math.min(box.top, y);
      box.bottom = Math.max(box.bottom, y + 1);
      pixels++;
    }
    return { pixels, box: pixels > 0 ? box : null, screen: { width: image.width, height: image.height } };
  }, png.toString('base64'));
}
