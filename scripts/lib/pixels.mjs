/**
 * Compares two PNGs, given as base64, pixel by pixel in `page`. Returns the pixel count, how many changed, the largest
 * change in any channel, and a PNG (base64) that shows each changed pixel brighter the more it changed.
 */
export function diffPngs(page, a, b) {
  return page.evaluate(async ([a, b]) => {
    const pixels = async (b64) => {
      const image = new Image();
      image.src = `data:image/png;base64,${b64}`;
      await image.decode();
      const canvas = new OffscreenCanvas(image.width, image.height);
      const ctx = canvas.getContext('2d');
      ctx.drawImage(image, 0, 0);
      return ctx.getImageData(0, 0, image.width, image.height);
    };
    const [x, y] = await Promise.all([pixels(a), pixels(b)]);
    if (x.width !== y.width || x.height !== y.height) return { sizeMismatch: [x.width, x.height, y.width, y.height] };
    const diff = new ImageData(x.width, x.height);
    let changed = 0;
    let maxDelta = 0;
    for (let i = 0; i < x.data.length; i += 4) {
      const delta = Math.max(...[0, 1, 2].map((c) => Math.abs(x.data[i + c] - y.data[i + c])));
      if (delta > 0) changed++;
      maxDelta = Math.max(maxDelta, delta);
      const shown = delta === 0 ? 0 : Math.min(255, 64 + delta * 16);
      diff.data.set([shown, shown, shown, 255], i);
    }
    const canvas = new OffscreenCanvas(x.width, x.height);
    canvas.getContext('2d').putImageData(diff, 0, 0);
    const blob = await canvas.convertToBlob({ type: 'image/png' });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return { pixels: x.width * x.height, changed, maxDelta, diffPng: btoa(binary) };
  }, [a, b]);
}

/** The sum of every pixel's red, green and blue in a PNG given as base64, decoded in `page`. */
export function brightness(page, png) {
  return page.evaluate(async (b64) => {
    const image = new Image();
    image.src = `data:image/png;base64,${b64}`;
    await image.decode();
    const canvas = new OffscreenCanvas(image.width, image.height);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0);
    const { data } = ctx.getImageData(0, 0, image.width, image.height);
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) sum += data[i] + data[i + 1] + data[i + 2];
    return sum;
  }, png);
}
